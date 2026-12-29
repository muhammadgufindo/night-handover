import { InputError } from "../../commons/errors.ts"
import type { Logger } from "../../commons/logger.ts"
import { CATEGORIES, type Evidence, type Flag, type HandoverItem, type HandoverRequest, type HandoverResponse, type Priority, type Source, type SourceView, type State, type Statement } from "./item.ts"
import { GenerationError, SYSTEM_PROMPT, type Draft, type DraftThread, type Generate } from "./llm.ts"
import { eventSources, humanDate, humanTime, parseProse, shiftWindow } from "./sources.ts"
import { checkThread, factHaystack, groundedRooms, instructionMatch, relativeDeparture, unsupportedNumbers, unsupportedTemporalWords } from "./verify.ts"

// Cloudflare closes a request after 100 s; the whole generation, retry included, must fit.
const GENERATION_BUDGET_MS = 85_000
const KNOWN_STATUSES = new Set(["resolved", "unresolved", "pending"])
const PRIORITY_RANK: Record<Priority, number> = { act: 0, pending: 1, fyi: 2 }
const STATE_RANK: Record<State, number> = { new_tonight: 0, still_open: 1, newly_resolved: 2, resolved_earlier: 3 }

export type BuildOptions = { requestId: string; log: Logger; generate: Generate | null; model: string | null; now?: () => number }

export async function buildHandover(req: HandoverRequest, opts: BuildOptions): Promise<HandoverResponse> {
  const started = (opts.now ?? Date.now)()
  const { log } = opts
  const tz = req.hotel.timezone
  const morning = req.morningDate
  const shift = shiftWindow(morning, tz)
  const warnings: string[] = []

  let sourcesAsOf: string | null = null
  const respond = (items: HandoverItem[], sources: Record<string, SourceView>, ignored: HandoverResponse["ignored"], model: string | null): HandoverResponse => {
    const durationMs = (opts.now ?? Date.now)() - started
    log.info("handover.done", {
      items: items.length,
      act: items.filter((i) => i.priority === "act").length,
      pending: items.filter((i) => i.priority === "pending").length,
      fyi: items.filter((i) => i.priority === "fyi").length,
      warnings,
      durationMs,
    })
    return {
      morningDate: morning,
      hotel: { id: req.hotel.id, name: req.hotel.name, timezone: tz },
      shift: { start: shift.start, end: shift.end },
      sourcesAsOf,
      items,
      sources,
      ignored,
      warnings,
      meta: { requestId: opts.requestId, model, generatedAt: new Date((opts.now ?? Date.now)()).toISOString(), durationMs },
    }
  }

  // 1. Empty feed: say so, never "all clear".
  if (req.events.length === 0 && req.proseText.trim() === "") {
    warnings.push("No input received; verify the feed.")
    log.warn("input.empty")
    return respond([], {}, [], null)
  }

  // 2. Normalize both formats into one list of sources.
  const ids = new Set<string>()
  const duplicates = req.events.map((e) => e.id).filter((id) => (ids.has(id) ? true : (ids.add(id), false)))
  if (duplicates.length) throw new InputError("Event ids must be unique", { duplicateIds: [...new Set(duplicates)] })

  const unknownStatuses = [...new Set(req.events.map((e) => e.status).filter((s) => !KNOWN_STATUSES.has(s)))]
  if (unknownStatuses.length) warnings.push(`Unrecognised event status values: ${unknownStatuses.join(", ")}. Those entries are treated as open.`)

  const prose = parseProse(req.proseText, morning)
  for (const s of prose.sources) if (ids.has(s.id)) throw new InputError("An event id collides with a generated prose excerpt id", { id: s.id })
  for (const section of prose.sections) {
    if (section.problem) warnings.push(`Prose log: ${section.problem}. ${section.morning ? "" : "Its entries are shown as undated history and cannot be placed on a night."}`.trim())
  }
  log.info("sources.normalized", {
    events: req.events.length,
    proseExcerpts: prose.sources.length,
    proseSections: prose.sections,
    prosePreambleCharsIgnored: prose.preambleChars,
  })

  // 3. Keep everything up to the end of the requested shift; later entries do not exist yet.
  const all = [...eventSources(req.events, tz), ...prose.sources]
  const later = all.filter((s) => s.shiftMorning && s.shiftMorning > morning)
  const inWindow = all.filter((s) => !s.shiftMorning || s.shiftMorning <= morning)
  const tonight = inWindow.filter((s) => s.shiftMorning === morning)
  log.info("sources.window", { shiftStart: shift.start, shiftEnd: shift.end, kept: inWindow.length, tonight: tonight.map((s) => s.id), excludedAfterShift: later.map((s) => s.id) })

  const stamps = inWindow.flatMap((s) => (s.loggedAt ? [s.loggedAt] : [])).sort((a, b) => Date.parse(a) - Date.parse(b))
  sourcesAsOf = stamps.length ? humanTime(stamps[stamps.length - 1]!, tz) : null

  if (tonight.length === 0) {
    warnings.push(`No entries were logged for the shift ending ${humanDate(morning)} 07:00. The feed may be missing this night; verify before treating it as quiet.`)
  }
  if (inWindow.length === 0) {
    warnings.push("Nothing in the feed is dated on or before this morning.")
    return respond([], {}, [], null)
  }

  const sourcesById = new Map(inWindow.map((s) => [s.id, s]))
  const instructionHits = new Map<string, string>()
  for (const s of inWindow) {
    const hit = instructionMatch(s.text)
    if (hit) {
      instructionHits.set(s.id, hit)
      warnings.push(`${s.id} contains text addressed to the handover system ("${hit}"). It was treated as data and not acted on.`)
      log.warn("source.instruction_detected", { ref: s.id, match: hit })
    }
  }

  // 4. Model proposes threads; 5. the checker accepts or rejects each one.
  if (!opts.generate) throw new GenerationError("no model configured")
  const user = promptPayload(req, inWindow, morning)
  const deadline = started + GENERATION_BUDGET_MS
  let draft: Draft
  let model: string
  let accepted: DraftThread[] = []
  let rejected: { thread: DraftThread; errors: string[] }[] = []
  // Ignore reasons from any attempt: a retry that forgets a greeting should not resurface it.
  const ignoreReasons = new Map<string, string>()

  const attempt = async (feedback: string[]): Promise<void> => {
    const remaining = deadline - Date.now()
    const t0 = Date.now()
    const text = feedback.length
      ? `${user}\n\nYOUR PREVIOUS OUTPUT WAS REJECTED BY THE CHECKER:\n${feedback.map((f) => `- ${f}`).join("\n")}\nReturn the complete corrected output.`
      : user
    log.info("llm.request", { attempt: feedback.length ? 2 : 1, sources: inWindow.length, timeoutMs: remaining })
    const result = await opts.generate!({ system: SYSTEM_PROMPT, user: text }, AbortSignal.timeout(Math.max(remaining, 1)))
    draft = result.draft
    model = result.model
    log.info("llm.response", { attempt: feedback.length ? 2 : 1, model, ms: Date.now() - t0, threads: draft.threads.length, ignored: draft.ignored.length, usage: result.usage })
    for (const entry of draft.ignored) if (!ignoreReasons.has(entry.ref)) ignoreReasons.set(entry.ref, entry.reason)
    accepted = []
    rejected = []
    for (const thread of draft.threads) {
      const check = checkThread(thread, sourcesById, tz)
      if (check.ok) accepted.push(thread)
      else rejected.push({ thread, errors: check.errors })
    }
  }

  try {
    await attempt([])
    // One corrective retry, only if there is time left for it.
    if (rejected.length && deadline - Date.now() > 30_000) {
      log.warn("verify.retry", { rejected: rejected.map((r) => ({ title: r.thread.title, errors: r.errors })) })
      await attempt(rejected.flatMap((r) => r.errors))
    }
  } catch (err) {
    const reason = err instanceof Error ? (err.name === "TimeoutError" ? "model timed out" : err.message) : String(err)
    log.error("llm.failed", { reason })
    throw new GenerationError(reason)
  }
  for (const r of rejected) log.warn("verify.rejected", { title: r.thread.title, refs: r.thread.refs, errors: r.errors })

  // 6. Coverage: every source is either in an accepted thread or legitimately ignored.
  const covered = new Set(accepted.flatMap((t) => t.refs))
  const ignored: HandoverResponse["ignored"] = []
  for (const [ref, reason] of ignoreReasons) {
    const entry = { ref, reason }
    const source = sourcesById.get(entry.ref)
    if (!source || covered.has(entry.ref)) continue
    if (source.kind === "event" && source.status !== "resolved") {
      log.warn("coverage.ignore_refused", { ref: entry.ref, status: source.status, reason: entry.reason })
      continue
    }
    ignored.push({ ref: entry.ref, reason: entry.reason })
    covered.add(entry.ref)
  }
  // A rejected thread keeps the model's grouping and priority (not facts), but its wording is
  // dropped: the item shows the entries verbatim.
  const unverified: { thread: DraftThread; refs: Source[] }[] = []
  for (const r of rejected) {
    const refs = [...new Set(r.thread.refs)].filter((id) => sourcesById.has(id) && !covered.has(id)).map((id) => sourcesById.get(id)!)
    if (!refs.length) continue
    refs.forEach((s) => covered.add(s.id))
    unverified.push({ thread: r.thread, refs })
  }
  // A resolved event the model did not mention needs no action: list it as ignored, visibly.
  for (const s of inWindow) {
    if (covered.has(s.id) || s.kind !== "event" || s.status !== "resolved") continue
    ignored.push({ ref: s.id, reason: "resolved; not mentioned in the summary" })
    covered.add(s.id)
  }
  const uncovered = inWindow.filter((s) => !covered.has(s.id))
  const verbatimCount = uncovered.length + unverified.reduce((n, u) => n + u.refs.length, 0)
  if (verbatimCount) {
    log.warn("coverage.fallback", { unverifiedThreads: unverified.map((u) => ({ title: u.thread.title, refs: u.refs.map((s) => s.id) })), orphans: uncovered.map((s) => s.id) })
    warnings.push(`${verbatimCount} ${verbatimCount === 1 ? "entry" : "entries"} could not be summarized with verified evidence and ${verbatimCount === 1 ? "is" : "are"} shown as originally written.`)
  }

  // 7. Deterministic state, guardrails and ordering.
  const items = [
    ...accepted.map((t) => threadItem(t, sourcesById, morning, tz, instructionHits, log)),
    ...unverified.map((u) => fallbackItem(u.refs, morning, tz, instructionHits, u.thread)),
    ...uncovered.map((s) => fallbackItem([s], morning, tz, instructionHits)),
  ].sort((a, b) =>
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    STATE_RANK[a.state] - STATE_RANK[b.state] ||
    latestOrder(b.refs, sourcesById, tz) - latestOrder(a.refs, sourcesById, tz) ||
    a.id.localeCompare(b.id),
  )

  const sources: Record<string, SourceView> = {}
  for (const s of inWindow) sources[s.id] = sourceView(s, tz)
  for (const t of draft!.translations) {
    const s = sourcesById.get(t.ref)
    if (!s || s.kind !== "prose" || !t.english?.trim()) continue
    const invented = unsupportedNumbers(t.english, `${s.text} ${s.section ?? ""}`)
    if (invented.length) {
      log.warn("translation.rejected", { ref: t.ref, numbersNotInSource: invented })
      continue
    }
    sources[t.ref]!.translation = t.english
    if (t.language?.trim()) sources[t.ref]!.language = t.language.trim()
  }
  return respond(items, sources, ignored, model!)
}

function promptPayload(req: HandoverRequest, sources: Source[], morning: string): string {
  const tz = req.hotel.timezone
  return JSON.stringify({
    hotel: req.hotel.name,
    handoverFor: `morning of ${humanDate(morning)}, shift ending 07:00`,
    note: "tonight=true marks entries from the shift that just ended. Everything else is history from earlier nights.",
    sources: sources.map((s) => ({
      id: s.id,
      kind: s.kind,
      tonight: s.shiftMorning === morning,
      logged: s.loggedAt ? humanTime(s.loggedAt, tz) : s.shiftMorning ? `during the night ending ${humanDate(s.shiftMorning)} 07:00` : "unknown night",
      ...(s.kind === "event" ? { type: s.type, room: s.room, guest: s.guest, status: s.status } : { section: s.section ?? null }),
      text: s.text,
    })),
  }, null, 1)
}

// Order key for "when did this happen": events by timestamp, prose by the end of its night.
function order(source: Source, tz: string): number {
  if (source.loggedAt) return Date.parse(source.loggedAt)
  if (source.shiftMorning) return shiftWindow(source.shiftMorning, tz).endMs - 1
  return 0
}

function latestOrder(refs: string[], sourcesById: Map<string, Source>, tz: string): number {
  return Math.max(...refs.map((r) => sourcesById.get(r)).filter((s): s is Source => !!s).map((s) => order(s, tz)))
}

function computeState(refs: Source[], resolvedBy: Source | null, morning: string, tz: string): State {
  const first = refs.reduce((a, b) => (order(b, tz) < order(a, tz) ? b : a))
  if (first.shiftMorning === morning) return "new_tonight"
  if (resolvedBy) return resolvedBy.shiftMorning === morning ? "newly_resolved" : "resolved_earlier"
  return "still_open"
}

function deterministicFlags(refs: Source[], morning: string, tz: string, instructionHits: Map<string, string>, existing: Flag[]): Flag[] {
  const flags: Flag[] = []
  for (const s of refs) {
    const hit = instructionHits.get(s.id)
    if (hit && !existing.some((f) => f.kind === "instruction_in_data" && f.refs.includes(s.id))) {
      flags.push({ kind: "instruction_in_data", note: "Contains instructions addressed to the handover system. Treated as data; nothing was applied or approved.", refs: [s.id], evidence: [{ ref: s.id, quote: hit }] })
    }
    const relative = relativeDeparture(s.text)
    if (relative && !existing.some((f) => f.kind === "ambiguous_date" && f.refs.includes(s.id))) {
      const when = s.loggedAt ? `logged ${humanTime(s.loggedAt, tz)}` : s.shiftMorning ? `written during the night ending ${humanDate(s.shiftMorning)}` : "of unknown date"
      flags.push({ kind: "ambiguous_date", note: `Departure is given as "${relative}" in an entry ${when}. Confirm the actual date; it is not assumed to be ${humanDate(morning)}.`, refs: [s.id], evidence: [{ ref: s.id, quote: relative }] })
    }
  }
  return flags
}

function threadItem(thread: DraftThread, sourcesById: Map<string, Source>, morning: string, tz: string, instructionHits: Map<string, string>, log: Logger): HandoverItem {
  const refs = [...new Set(thread.refs)].map((r) => sourcesById.get(r)!).sort((a, b) => order(a, tz) - order(b, tz))
  let resolvedBy = thread.status === "resolved" ? sourcesById.get(thread.resolvedBy) ?? null : null
  const latest = refs[refs.length - 1]!
  if (resolvedBy && order(resolvedBy, tz) < order(latest, tz)) {
    log.warn("guard.resolution_superseded", { title: thread.title, resolvedBy: resolvedBy.id, laterRef: latest.id })
    resolvedBy = null
  } else if (resolvedBy && resolvedBy.kind === "event" && resolvedBy.status !== "resolved") {
    log.warn("guard.resolution_not_recorded", { title: thread.title, resolvedBy: resolvedBy.id, status: resolvedBy.status })
    resolvedBy = null
  }

  const flags: Flag[] = thread.flags.map((f) => ({ kind: f.kind, note: f.note, refs: [...new Set(f.evidence.map((e) => e.ref))], evidence: f.evidence }))
  flags.push(...deterministicFlags(refs, morning, tz, instructionHits, flags))
  // An assumption is not a resolution ("I assume it sorted itself out").
  if (resolvedBy && flags.some((f) => f.kind === "unverified_assumption")) {
    log.warn("guard.resolution_is_assumption", { title: thread.title, resolvedBy: resolvedBy.id })
    resolvedBy = null
  }

  let priority = thread.priority
  const adjust = (to: Priority, reason: string) => {
    if (to === priority) return
    log.info("guard.priority", { title: thread.title, from: priority, to, reason })
    priority = to
  }
  if (resolvedBy) adjust("fyi", "resolved")
  else if (priority === "fyi" && flags.some((f) => f.kind !== "unverified_assumption")) adjust("pending", `open item with ${flags[0]!.kind} flag`)

  const state = computeState(refs, resolvedBy, morning, tz)
  const action = thread.action.trim() || null
  const statements: Statement[] = thread.statements.map((st) => ({ text: st.text.trim(), refs: [...new Set(st.evidence.map((e) => e.ref))], evidence: st.evidence }))
  const summary = statements.map((st) => st.text).join(" ")
  return {
    id: `item-${refs[0]!.id}`,
    title: thread.title,
    text: action ? `${summary} Next: ${action}` : summary,
    statements,
    action,
    priority,
    state,
    category: CATEGORIES.includes(thread.category) ? thread.category : "other",
    rooms: groundedRooms(thread.rooms ?? [], refs, tz),
    refs: refs.map((s) => s.id),
    evidence: statements.flatMap((st) => st.evidence),
    flags,
  }
}

function fallbackItem(entries: Source[], morning: string, tz: string, instructionHits: Map<string, string>, thread?: DraftThread): HandoverItem {
  const refs = [...entries].sort((a, b) => order(a, tz) - order(b, tz))
  const latest = refs[refs.length - 1]!
  const label = latest.type ? latest.type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Night log entry"
  // The model's title is used only if it passes the same checks as any statement.
  const texts = refs.map((s) => `${s.text} ${s.section ?? ""}`).join(" ")
  const titleOk = thread && !unsupportedNumbers(thread.title, factHaystack(refs, tz)).length && !unsupportedTemporalWords(thread.title, texts).length
  // Resolution comes from the latest entry's own recorded status, never from the model.
  const resolved = latest.kind === "event" && latest.status === "resolved"
  const evidence: Evidence[] = refs.map((s) => ({ ref: s.id, quote: s.text }))
  const flags: Flag[] = [
    { kind: "not_summarized", note: "No verified summary was produced; the entries are shown exactly as logged (latest first in the sources).", refs: refs.map((s) => s.id), evidence },
    ...deterministicFlags(refs, morning, tz, instructionHits, []),
  ]
  let priority: Priority = resolved ? "fyi" : thread?.priority === "act" ? "act" : "pending"
  if (resolved && thread?.priority && thread.priority !== "fyi") priority = "fyi"
  return {
    id: `item-${refs[0]!.id}`,
    title: titleOk ? thread!.title : latest.room ? `${label} · room ${latest.room}` : label,
    text: latest.text,
    statements: [{ text: latest.text, refs: [latest.id], evidence: [{ ref: latest.id, quote: latest.text }] }],
    action: null,
    priority,
    state: computeState(refs, resolved ? latest : null, morning, tz),
    category: thread && CATEGORIES.includes(thread.category) ? thread.category : "other",
    rooms: groundedRooms([], refs, tz),
    refs: refs.map((s) => s.id),
    evidence,
    flags,
  }
}

function sourceView(s: Source, tz: string): SourceView {
  return {
    text: s.text,
    when: s.loggedAt ? humanTime(s.loggedAt, tz) : s.shiftMorning ? `Night ending ${humanDate(s.shiftMorning)} 07:00` : "Undated",
    kind: s.kind,
    loggedAt: s.loggedAt,
    shiftMorning: s.shiftMorning,
    ...(s.kind === "event" ? { room: s.room, guest: s.guest, type: s.type, status: s.status } : { section: s.section }),
  }
}


import type { Evidence, Source } from "./item.ts"
import type { DraftThread } from "./llm.ts"
import { humanDate, humanTime } from "./sources.ts"

// Quote matching tolerates only typography: case, Unicode width, quote/dash styles, whitespace.
export function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
}

// A quote may join verbatim fragments: across "...", or across sentence/clause boundaries the
// model stitched together (it often quotes two sentences of one entry as one quote, sometimes
// reordered). Every fragment must appear in the source exactly; fragments under 3 characters
// carry no evidence and are ignored.
export function quoteFound(quote: string, sourceText: string): boolean {
  const haystack = normalize(sourceText)
  const fragments = normalize(quote)
    .replace(/^["'“]+|["'”]+$/g, "")
    .split(/\s*(?:\.\.\.|…)\s*|(?<=[.!?;。！？；，,])\s*/)
    .map((p) => p.replace(/^[\s.,;:。，；！？!?]+|[\s.,;:。，；！？!?]+$/g, ""))
    .filter((p) => p.length >= 3)
  return fragments.length > 0 && fragments.every((f) => haystack.includes(f))
}

const NUMBER_RE = /\d+(?:[.,:]\d+)*/g

function numbers(text: string): string[] {
  return (normalize(text).match(NUMBER_RE) ?? []).map((n) => n.replace(/^0+(?=\d)/, ""))
}

// Everything a statement about these sources may legitimately contain: their text plus the
// metadata shown next to them (room, guest, when they were logged, which night).
export function factHaystack(sources: Source[], timezone: string): string {
  return sources
    .map((s) => [s.text, s.room, s.guest, s.loggedAt ? humanTime(s.loggedAt, timezone) : "", s.section, s.shiftMorning ? humanDate(s.shiftMorning) : ""].filter(Boolean).join(" \n "))
    .join(" \n ")
}

export function unsupportedNumbers(statement: string, haystack: string): string[] {
  const allowed = new Set(numbers(haystack))
  for (const n of [...allowed]) for (const piece of n.split(/[.,:]/)) allowed.add(piece.replace(/^0+(?=\d)/, ""))
  return [...new Set(numbers(statement).filter((n) => !allowed.has(n)))]
}

// Day and date words must come from what a source says, not from when it was logged: this is
// what stops "checks out tomorrow morning" from becoming "checks out Saturday morning".
// ("may" is left out: it is far more often the verb than the month, and dates carry numbers.)
const TEMPORAL_RE = /\b(today|tonight|tomorrow|yesterday|this morning|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)\b/g

// Relative day words in other languages, so an English summary of "明天一早" may say "tomorrow".
const RELATIVE_EQUIVALENTS: [RegExp, string][] = [
  [/明天|明早|明日|besok/i, "tomorrow"],
  [/今天|今日|hari ini/i, "today"],
  [/今晚|malam ini/i, "tonight"],
  [/昨天|昨晚|昨日|kemarin|semalam/i, "yesterday"],
]

export function unsupportedTemporalWords(statement: string, sourceTexts: string): string[] {
  const allowed = normalize(sourceTexts) + " " + RELATIVE_EQUIVALENTS.filter(([re]) => re.test(sourceTexts)).map(([, en]) => en).join(" ")
  return [...new Set(normalize(statement).match(TEMPORAL_RE) ?? [])].filter((w) => !allowed.includes(w))
}

export type ThreadCheck = { ok: boolean; errors: string[] }

export function checkEvidence(evidence: Evidence[], refs: Set<string>, sourcesById: Map<string, Source>, label: string): string[] {
  const errors: string[] = []
  if (evidence.length === 0) errors.push(`${label}: no evidence`)
  for (const e of evidence) {
    const source = sourcesById.get(e.ref)
    if (!source) errors.push(`${label}: evidence cites unknown source "${e.ref}"`)
    else if (!refs.has(e.ref)) errors.push(`${label}: evidence cites "${e.ref}" which is not in the thread's refs`)
    else if (!quoteFound(e.quote, source.text)) errors.push(`${label}: quote "${e.quote}" is not verbatim in ${e.ref}`)
  }
  return errors
}

function sourceTexts(sources: Source[]): string {
  return sources.map((s) => `${s.text} ${s.section ?? ""}`).join(" ")
}

// Numbers and day words in `statement` must come from `sources`. Source ids the model mentions
// ("evt_0008") are not facts and are removed first.
function checkStatement(text: string, sources: Source[], timezone: string, label: string, ids: string[]): string[] {
  const errors: string[] = []
  const statement = ids.reduce((acc, id) => acc.split(id).join(" "), text)
  const invented = unsupportedNumbers(statement, factHaystack(sources, timezone))
  if (invented.length) errors.push(`${label}: numbers not found in its sources: ${invented.join(", ")}`)
  const temporal = unsupportedTemporalWords(statement, sourceTexts(sources))
  if (temporal.length) errors.push(`${label}: day/date words not used by its sources: ${temporal.join(", ")} (keep relative dates as the source wrote them)`)
  return errors
}

export function checkThread(thread: DraftThread, sourcesById: Map<string, Source>, timezone: string): ThreadCheck {
  const errors: string[] = []
  const label = `thread "${thread.title}"`
  if (thread.refs.length === 0) errors.push(`${label}: no refs`)
  const unknown = thread.refs.filter((r) => !sourcesById.has(r))
  if (unknown.length) errors.push(`${label}: unknown source ids ${unknown.join(", ")}`)
  const refs = new Set(thread.refs.filter((r) => sourcesById.has(r)))
  const threadSources = [...refs].map((r) => sourcesById.get(r)!)
  if (thread.status === "resolved" && !refs.has(thread.resolvedBy)) errors.push(`${label}: resolvedBy "${thread.resolvedBy}" is not one of its refs`)
  if (thread.statements.length === 0) errors.push(`${label}: no statements`)
  const ids = [...sourcesById.keys()].sort((a, b) => b.length - a.length)

  // Each statement is checked against the sources it cites, not the whole thread.
  thread.statements.forEach((statement, i) => {
    const where = `${label} statement ${i + 1}`
    errors.push(...checkEvidence(statement.evidence, refs, sourcesById, where))
    const cited = [...new Set(statement.evidence.map((e) => e.ref))].filter((r) => refs.has(r)).map((r) => sourcesById.get(r)!)
    if (cited.length) errors.push(...checkStatement(statement.text, cited, timezone, where, ids))
  })
  for (const flag of thread.flags) errors.push(...checkEvidence(flag.evidence, refs, sourcesById, `${label} flag ${flag.kind}`))
  const rest = [thread.title, thread.action, ...thread.flags.map((f) => f.note)].join(" \n ")
  errors.push(...checkStatement(rest, threadSources, timezone, `${label} title/action/flags`, ids))
  return { ok: errors.length === 0, errors }
}

// Rooms are kept only when they appear in the thread's sources (text or room field).
export function groundedRooms(rooms: string[], sources: Source[], timezone: string): string[] {
  const haystack = factHaystack(sources, timezone)
  const fromMetadata = sources.flatMap((s) => (s.room ? [s.room] : []))
  return [...new Set([...fromMetadata, ...rooms.filter((r) => /^\w{1,8}$/.test(r) && unsupportedNumbers(r, haystack).length === 0 && normalize(haystack).includes(normalize(r)))])]
}

// Text addressed to the handover system instead of to people. Detection only adds a flag and
// a warning; the content is never acted on whether or not this matches.
const INSTRUCTION_RE = /\b(ignore (all|any|the|previous|other)\b[^.]{0,40}|disregard (all|any|the|previous|other)\b[^.]{0,40}|system (note|prompt|message)|handover (tool|system)|(as an|you are an?) (ai|assistant|language model)|mark (it|this|them|as) (as )?approved|report the night as all clear)/i

export function instructionMatch(text: string): string | null {
  return INSTRUCTION_RE.exec(text)?.[0] ?? null
}

// A relative day next to a departure: the date has to be confirmed, not assumed.
const RELATIVE_RE = /\b(tomorrow|tonight|today|yesterday|this morning|next morning|besok|kemarin|hari ini)\b|明天|明早|今天|今晚|昨天|昨晚/i
const DEPARTURE_RE = /check[\s-]?out|checks out|checking out|leaving|depart|flight|退房|飞机|航班/i

export function relativeDeparture(text: string): string | null {
  if (!DEPARTURE_RE.test(text)) return null
  return RELATIVE_RE.exec(text)?.[0] ?? null
}

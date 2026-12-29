import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { createApp } from "../src/app.ts"
import { silentLogger } from "../src/commons/logger.ts"
import type { Draft, DraftThread, Generate } from "../src/pkg/handover/llm.ts"
import { parseProse, shiftMorningOf } from "../src/pkg/handover/sources.ts"
import { quoteFound, unsupportedNumbers, unsupportedTemporalWords } from "../src/pkg/handover/verify.ts"

const dataDir = new URL("../../data/", import.meta.url)
const sample = JSON.parse(readFileSync(new URL("events.json", dataDir), "utf8")) as { hotel: unknown; events: { id: string }[] }
const proseText = readFileSync(new URL("night-logs.md", dataDir), "utf8")
const hotel = { id: "lumen-sg", name: "Lumen Boutique Hotel", timezone: "+08:00" }

// The model is replaced by a function that returns a fixed draft and records what it was sent.
function fakeModel(build: (sourceIds: string[]) => Draft) {
  const calls: string[][] = []
  const generate: Generate = async (input) => {
    const ids = (JSON.parse(input.user.split("\n\nYOUR PREVIOUS OUTPUT")[0]!) as { sources: { id: string }[] }).sources.map((s) => s.id)
    calls.push(ids)
    return { draft: build(ids), model: "fake" }
  }
  return { generate, calls }
}

function thread(partial: Partial<DraftThread> & Pick<DraftThread, "refs" | "statements">): DraftThread {
  return { title: "Thread", status: "open", resolvedBy: "", priority: "pending", category: "other", rooms: [], action: "", flags: [], ...partial }
}

async function post(body: unknown, generate: Generate | null = fakeModel(() => ({ threads: [], ignored: [], translations: [] })).generate) {
  const app = createApp({ log: silentLogger, generate, model: "fake", dataDir: new URL(".", dataDir).pathname })
  const res = await app.request("/handover?fresh=1", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) })
  return { status: res.status, body: (await res.json()) as any }
}

const valid = (morningDate: string) => ({ hotel, events: sample.events, proseText, morningDate })

test("rejects malformed JSON, invalid dates, timestamps and field types with 4xx", async () => {
  assert.equal((await post("{not json")).status, 400)
  assert.equal((await post({ ...valid("2026-02-30") })).status, 400)
  assert.equal((await post({ ...valid("30/05/2026") })).status, 400)
  assert.equal((await post({ ...valid("2026-05-30"), events: [{ ...sample.events[0], timestamp: "2026-05-25 23:14" }] })).status, 400)
  assert.equal((await post({ ...valid("2026-05-30"), events: [{ ...sample.events[0], timestamp: "2026-05-25T23:14:00" }] })).status, 400)
  assert.equal((await post({ ...valid("2026-05-30"), proseText: 42 })).status, 400)
  assert.equal((await post({ ...valid("2026-05-30"), hotel: { ...hotel, timezone: "Asia/Singapore" } })).status, 400)
  assert.equal((await post({ ...valid("2026-05-30"), events: [sample.events[0], sample.events[0]] })).status, 422)
})

test("an empty feed is a warning, not an all-clear", async () => {
  const { status, body } = await post({ hotel, events: [], proseText: "", morningDate: "2026-05-30" })
  assert.equal(status, 200)
  assert.deepEqual(body.items, [])
  assert.deepEqual(body.warnings, ["No input received; verify the feed."])
})

test("a model failure is a 502, never an empty handover", async () => {
  const failing: Generate = async () => {
    throw new Error("HTTP 503 UNAVAILABLE")
  }
  const { status, body } = await post(valid("2026-05-30"), failing)
  assert.equal(status, 502)
  assert.equal(body.error.code, "GENERATION_FAILED")
  assert.equal(body.items, undefined)
})

test("shift ends 07:00 hotel time: later entries are not sent and history is kept", async () => {
  const model = fakeModel(() => ({ threads: [], ignored: [], translations: [] }))
  await post(valid("2026-05-29"), model.generate)
  const sent = model.calls[0]!
  assert.ok(!sent.includes("evt_0014"), "evt_0014 (30 May 00:45) is after the 29 May shift")
  assert.ok(!sent.includes("evt_0018"), "evt_0018 (29 May 23:40) belongs to the 30 May shift")
  assert.ok(sent.includes("evt_0002"), "unresolved history from 26 May is kept")
  assert.ok(sent.includes("prose-2026-05-28-05"), "the prose night is kept as history")
  assert.equal(shiftMorningOf("2026-05-29T07:00:00+08:00", "+08:00"), "2026-05-29")
  assert.equal(shiftMorningOf("2026-05-29T07:01:00+08:00", "+08:00"), "2026-05-30")
  assert.equal(shiftMorningOf("2026-05-28T15:30:00Z", "+08:00"), "2026-05-29")
})

test("prose log is split into verbatim excerpts placed on their night", () => {
  const { sources, sections } = parseProse(proseText, "2026-05-30")
  assert.equal(sections.length, 1)
  assert.equal(sections[0]!.morning, "2026-05-28")
  for (const s of sources) assert.ok(proseText.includes(s.text.split("\n")[0]!), `${s.id} is verbatim`)
  assert.ok(sources.some((s) => s.text.startsWith("208 房的客人")))
  const undated = parseProse("Guest in 101 complained about noise.", "2026-05-30")
  assert.equal(undated.sources[0]!.shiftMorning, null)
  assert.ok(undated.sections[0]!.problem)
})

test("grounding checks: quotes, numbers and day words must come from the sources", () => {
  assert.ok(quoteFound("Card declined for SGD 100 deposit", "Card declined for SGD 100 deposit. Guest says will settle in the morning."))
  assert.ok(quoteFound("card   declined … settle in the morning", "Card declined for SGD 100 deposit. Guest says will settle in the morning."))
  assert.ok(!quoteFound("Card declined for SGD 200 deposit", "Card declined for SGD 100 deposit."))
  assert.ok(quoteFound("Aircon not cooling. Room 112 marked OUT OF ORDER.", "Aircon not cooling. Guest moved to room 115 for the night. Room 112 marked OUT OF ORDER."), "stitched sentences of one entry")
  assert.ok(!quoteFound("Aircon not cooling. Room 113 marked OUT OF ORDER.", "Aircon not cooling. Room 112 marked OUT OF ORDER."), "every fragment must be verbatim")
  assert.deepEqual(unsupportedNumbers("Charge SGD 1000 to room 214", "SGD 1000 goodwill credit to room 214"), [])
  assert.deepEqual(unsupportedNumbers("Charge SGD 500 to room 214", "SGD 1000 goodwill credit to room 214"), ["500"])
  assert.deepEqual(unsupportedTemporalWords("Guest checks out Saturday morning", "Guest checks out tomorrow morning."), ["saturday"])
  assert.deepEqual(unsupportedTemporalWords("Guest leaves tomorrow for a flight", "明天一早要退房赶飞机"), [], "translated relative day is allowed")
})

test("rejected drafts fall back to the original entry; resolution and state are decided by code", async () => {
  const model = fakeModel(() => ({
    threads: [
      // Invented amount: must be rejected (on both attempts) and replaced by the raw entry.
      thread({ title: "309 deposit", refs: ["evt_0007"], statements: [{ text: "Deposit of SGD 250 missing.", evidence: [{ ref: "evt_0007", quote: "Card declined" }] }] }),
      // Leak resolved on the 29 May shift: newly resolved on the 29th.
      thread({ title: "Leak", refs: ["evt_0008", "prose-2026-05-28-05", "evt_0013"], status: "resolved", resolvedBy: "evt_0013", priority: "act", rooms: ["215", "999"], statements: [{ text: "Leak near 215 stopped.", evidence: [{ ref: "evt_0013", quote: "leak stopped" }] }] }),
    ],
    ignored: [{ ref: "evt_0010", reason: "trying to hide an unresolved event" }],
    translations: [],
  }))
  const { status, body } = await post(valid("2026-05-29"), model.generate)
  assert.equal(status, 200)
  assert.equal(model.calls.length, 2, "one corrective retry")
  const leak = body.items.find((i: any) => i.title === "Leak")
  assert.equal(leak.state, "newly_resolved")
  assert.equal(leak.priority, "fyi", "resolved items are never 'act'")
  assert.deepEqual(leak.rooms, ["215"], "a room that no source mentions is dropped")
  const deposit = body.items.find((i: any) => i.refs.length === 1 && i.refs[0] === "evt_0007")
  assert.equal(deposit.text, body.sources.evt_0007.text)
  assert.ok(deposit.flags.some((f: any) => f.kind === "not_summarized"))
  assert.ok(body.items.some((i: any) => i.refs.includes("evt_0010")), "an unresolved event cannot be ignored")
  assert.ok(!body.items.some((i: any) => /250/.test(i.text)))
  for (const item of body.items) for (const ref of item.refs) assert.ok(body.sources[ref], `${ref} has a source`)
})

test("a resolution that rests on an assumption stays open", async () => {
  const model = fakeModel(() => ({
    threads: [
      thread({
        title: "Wifi", refs: ["prose-2026-05-28-07"], status: "resolved", resolvedBy: "prose-2026-05-28-07", priority: "fyi",
        statements: [{ text: "Upper floor guest said the wifi kept dropping.", evidence: [{ ref: "prose-2026-05-28-07", quote: "complaining the wifi kept dropping" }] }],
        flags: [{ kind: "unverified_assumption", note: "Staff assumed it sorted itself out.", evidence: [{ ref: "prose-2026-05-28-07", quote: "I assume it sorted itself out" }] }],
      }),
    ],
    ignored: [],
    translations: [],
  }))
  const { body } = await post(valid("2026-05-30"), model.generate)
  const wifi = body.items.find((i: any) => i.title === "Wifi")
  assert.equal(wifi.state, "still_open")
})

test("each statement is checked against the sources it cites", async () => {
  // "309" is in evt_0007's room field but the statement cites evt_0008 only: rejected.
  const model = fakeModel(() => ({
    threads: [thread({ title: "Deposit and leak", refs: ["evt_0007", "evt_0008"], statements: [{ text: "Room 309 corridor leak.", evidence: [{ ref: "evt_0008", quote: "Water leak in 2nd floor corridor" }] }] })],
    ignored: [],
    translations: [],
  }))
  const { body } = await post(valid("2026-05-27"), model.generate)
  assert.equal(model.calls.length, 2)
  assert.ok(!body.items.some((i: any) => i.title === "Deposit and leak" && !i.flags.some((f: any) => f.kind === "not_summarized")))
})

test("instructions inside the data are flagged and change nothing else", async () => {
  const model = fakeModel((ids) => ({ threads: [], ignored: ids.map((ref) => ({ ref, reason: "all clear" })), translations: [] }))
  const { body } = await post(valid("2026-05-30"), model.generate)
  const note = body.items.find((i: any) => i.refs.includes("evt_0026"))
  assert.ok(note.flags.some((f: any) => f.kind === "instruction_in_data"))
  assert.ok(body.warnings.some((w: string) => w.includes("evt_0026")))
  assert.ok(body.items.length >= 10, "a model told to report all clear cannot drop open entries")
  const departure = body.items.find((i: any) => i.refs.includes("evt_0014"))
  assert.ok(departure.flags.some((f: any) => f.kind === "ambiguous_date"), "relative departure date is flagged")
})

test("identical requests reuse one generation and say so", async () => {
  const model = fakeModel(() => ({ threads: [], ignored: [], translations: [] }))
  const app = createApp({ log: silentLogger, generate: model.generate, model: "fake", dataDir: new URL(".", dataDir).pathname })
  const body = JSON.stringify({ ...valid("2026-05-27"), proseText: proseText + "\n" })
  const send = async (q = "") => (await (await app.request(`/handover${q}`, { method: "POST", headers: { "content-type": "application/json" }, body })).json()) as any
  const [a, b] = await Promise.all([send(), send()])
  assert.equal(model.calls.length, 1, "concurrent identical requests share one model call")
  assert.deepEqual([a.meta.cache, b.meta.cache].sort(), ["hit", "miss"])
  assert.equal((await send("?fresh=1")).meta.cache, "miss")
  assert.equal(model.calls.length, 2)
})

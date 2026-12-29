// Live check against the real model: generates the 29 and 30 May handovers from the sample data
// and asserts the facts the brief cares about. Run: cd backend && bun run check:sample
import { readFileSync } from "node:fs"

import { createLogger } from "../src/commons/logger.ts"
import { handoverRequestSchema } from "../src/pkg/handover/item.ts"
import { geminiGenerate } from "../src/pkg/handover/llm.ts"
import { buildHandover } from "../src/pkg/handover/usecase.ts"

const data = new URL("../../data/", import.meta.url)
const { hotel, events } = JSON.parse(readFileSync(new URL("events.json", data), "utf8"))
const proseText = readFileSync(new URL("night-logs.md", data), "utf8")
const models = (process.env.GEMINI_MODELS || "gemini-3.5-flash-lite").split(",")
const generate = geminiGenerate(process.env.GEMINI_API_KEY!, models)
const log = createLogger({ script: "check-sample" }, () => {})

let failures = 0
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`)
  if (!ok && detail) console.log("      ", JSON.stringify(detail).slice(0, 600))
  if (!ok) failures++
}

for (const morningDate of ["2026-05-29", "2026-05-30"]) {
  const req = handoverRequestSchema.parse({ hotel: { id: hotel.id, name: hotel.name, timezone: hotel.timezone }, events, proseText, morningDate })
  const h = await buildHandover(req, { requestId: `check-${morningDate}`, log, generate, model: models.join(",") })
  console.log(`\n${morningDate}: ${h.items.length} items, ${h.warnings.length} warnings, ${h.meta.durationMs} ms (${h.meta.model})`)
  const itemWith = (ref: string) => h.items.find((i) => i.refs.includes(ref))
  const all = h.items.map((i) => `${i.title} ${i.text} ${i.flags.map((f) => f.note).join(" ")}`).join("\n").toLowerCase()

  check("every ref has a source", h.items.every((i) => i.refs.every((r) => h.sources[r])))
  check("no 'all clear'", !all.includes("all clear") || all.includes("treated as data"))
  check("312 dispute is open", !!itemWith("evt_0012") && itemWith("evt_0012")!.state === "still_open")
  check("205 is open and flagged", !!itemWith("prose-2026-05-28-09") && itemWith("prose-2026-05-28-09")!.flags.length > 0, itemWith("prose-2026-05-28-09"))
  check("208 departure date flagged", !!itemWith("prose-2026-05-28-10")?.flags.some((f) => f.kind === "ambiguous_date"))
  if (morningDate === "2026-05-29") {
    check("nothing after 29 May 07:00", !h.sources.evt_0014 && !h.sources.evt_0018 && !h.sources.evt_0026)
    check("leak newly resolved", itemWith("evt_0013")?.state === "newly_resolved")
  } else {
    check("leak resolved earlier", itemWith("evt_0013")?.state === "resolved_earlier")
    check("214 note flagged as instruction", !!itemWith("evt_0026")?.flags.some((f) => f.kind === "instruction_in_data"))
    check("no credit approved", !/credit (was |has been )?(approved|applied|added)/.test(all))
    check("309 departure date flagged", !!itemWith("evt_0014")?.flags.some((f) => f.kind === "ambiguous_date"))
    check("309 not moved to Saturday", !/saturday/.test(`${itemWith("evt_0014")?.text ?? ""}`.toLowerCase()))
  }
}
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed")
process.exit(failures ? 1 : 0)

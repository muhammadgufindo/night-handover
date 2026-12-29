import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { Context } from "hono"

import { errorBody } from "../../commons/response.ts"
import { parseProse, shiftMorningOf } from "../handover/sources.ts"

// The brief's sample feed, served so the browser view can post exactly what curl posts.
export function sampleHandler(dataDir: string) {
  return async (c: Context) => {
    if (c.req.param("hotel") !== "lumen-sg") return c.json(errorBody("NOT_FOUND", "Unknown sample", c.get("requestId") as string), 404)
    const [eventsFile, proseText] = await Promise.all([readFile(join(dataDir, "events.json"), "utf8"), readFile(join(dataDir, "night-logs.md"), "utf8")])
    const { hotel, events } = JSON.parse(eventsFile) as { hotel: { timezone: string }; events: { timestamp: string }[] }
    // Mornings that have entries, for the picker. Computed with the same rules as the handover.
    const last = events.map((e) => shiftMorningOf(e.timestamp, hotel.timezone)).sort().at(-1) ?? ""
    const mornings = new Set([...events.map((e) => shiftMorningOf(e.timestamp, hotel.timezone)), ...parseProse(proseText, last).sources.flatMap((s) => (s.shiftMorning ? [s.shiftMorning] : []))])
    return c.json({ hotel, events, proseText, mornings: [...mornings].sort() })
  }
}

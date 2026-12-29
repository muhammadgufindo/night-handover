import { z } from "zod"

// Calendar date that really exists (2026-02-30 is rejected, not rolled over to March).
export function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [, y, m, d] = match.map(Number) as [number, number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

// ISO 8601 timestamp with an explicit offset. Without the offset "23:14" is ambiguous across
// hotels, so it is rejected instead of guessed.
const TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/

export function isValidTimestamp(value: string): boolean {
  const match = TIMESTAMP_RE.exec(value)
  return !!match && isRealDate(match[1]!) && !Number.isNaN(Date.parse(value))
}

export const OFFSET_RE = /^[+-]([01]\d|2[0-3]):[0-5]\d$/

const nullableText = z.string().nullable().optional()

export const eventSchema = z.looseObject({
  id: z.string().trim().min(1).max(200),
  timestamp: z.string().refine(isValidTimestamp, "must be an ISO 8601 timestamp with a UTC offset, e.g. 2026-05-29T23:40:00+08:00"),
  type: z.string().max(100),
  room: nullableText,
  guest: nullableText,
  description: z.string().max(10_000),
  status: z.string().max(50),
})

export const handoverRequestSchema = z.object({
  hotel: z.looseObject({
    id: z.string().trim().min(1).max(200),
    name: z.string().trim().min(1).max(200),
    timezone: z.string().regex(OFFSET_RE, "must be a UTC offset such as +08:00"),
  }),
  events: z.array(eventSchema).max(5_000),
  proseText: z.string().max(200_000),
  morningDate: z.string().refine(isRealDate, "must be a real calendar date in YYYY-MM-DD format"),
})

export type HotelEvent = z.infer<typeof eventSchema>
export type HandoverRequest = z.infer<typeof handoverRequestSchema>

// One piece of evidence: a structured event or a verbatim excerpt of the prose log.
export type Source = {
  id: string
  kind: "event" | "prose"
  text: string
  // When the entry was logged. Prose excerpts only carry the night they belong to.
  loggedAt: string | null
  // Morning (YYYY-MM-DD) whose shift contains the entry; null when it cannot be placed.
  shiftMorning: string | null
  room?: string | null
  guest?: string | null
  type?: string
  status?: string
  // Prose only: the heading the excerpt sits under (it carries the night's date).
  section?: string
}

export const PRIORITIES = ["act", "pending", "fyi"] as const
export const STATES = ["still_open", "newly_resolved", "new_tonight", "resolved_earlier"] as const
// Routing categories from front-office handover practice (a classification, not a fact).
export const CATEGORIES = ["arrival_departure", "payment", "room_maintenance", "compliance", "guest_issue", "safety_security", "other"] as const
export const FLAG_KINDS = ["contradiction", "incomplete", "ambiguous_date", "unverified_assumption", "instruction_in_data", "not_summarized"] as const

export type Priority = (typeof PRIORITIES)[number]
export type State = (typeof STATES)[number]
export type FlagKind = (typeof FLAG_KINDS)[number]
export type Category = (typeof CATEGORIES)[number]

export type Evidence = { ref: string; quote: string }
export type Flag = { kind: FlagKind; note: string; refs: string[]; evidence: Evidence[] }
// One sentence of an item's summary with the sources it rests on.
export type Statement = { text: string; refs: string[]; evidence: Evidence[] }

export type HandoverItem = {
  id: string
  title: string
  // The brief's single-field view: statements joined, then the proposed action.
  text: string
  statements: Statement[]
  action: string | null
  priority: Priority
  state: State
  category: Category
  rooms: string[]
  refs: string[]
  evidence: Evidence[]
  flags: Flag[]
}

export type SourceView = {
  text: string
  // When it was logged, in the hotel's timezone ("Sat 30 May 2026 00:45").
  when: string
  kind: Source["kind"]
  loggedAt: string | null
  shiftMorning: string | null
  room?: string | null
  guest?: string | null
  type?: string
  status?: string
  section?: string
  translation?: string
  // Language of the original text when it is not English (as named by the model, e.g. "Chinese").
  language?: string
}

export type HandoverResponse = {
  morningDate: string
  hotel: { id: string; name: string; timezone: string }
  shift: { start: string; end: string }
  // Time of the latest timestamped entry in the window, in the hotel's timezone.
  sourcesAsOf: string | null
  items: HandoverItem[]
  sources: Record<string, SourceView>
  ignored: { ref: string; reason: string }[]
  warnings: string[]
  meta: { requestId: string; model: string | null; generatedAt: string; durationMs: number; cache?: "hit" | "miss" }
}

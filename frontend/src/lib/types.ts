// Mirrors backend/src/pkg/handover/item.ts (response side).
export type Priority = "act" | "pending" | "fyi"
export type State = "still_open" | "newly_resolved" | "new_tonight" | "resolved_earlier"
export type Category = "arrival_departure" | "payment" | "room_maintenance" | "compliance" | "guest_issue" | "safety_security" | "other"
export type FlagKind = "contradiction" | "incomplete" | "ambiguous_date" | "unverified_assumption" | "instruction_in_data" | "not_summarized"
export type Evidence = { ref: string; quote: string }
export type Flag = { kind: FlagKind; note: string; refs: string[]; evidence: Evidence[] }
export type Statement = { text: string; refs: string[]; evidence: Evidence[] }

export type HandoverItem = {
  id: string
  title: string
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
  when: string
  kind: "event" | "prose"
  loggedAt: string | null
  shiftMorning: string | null
  room?: string | null
  guest?: string | null
  type?: string
  status?: string
  section?: string
  translation?: string
  language?: string
}

export type Handover = {
  morningDate: string
  hotel: { id: string; name: string; timezone: string }
  shift: { start: string; end: string }
  sourcesAsOf: string | null
  items: HandoverItem[]
  sources: Record<string, SourceView>
  ignored: { ref: string; reason: string }[]
  warnings: string[]
  meta: { requestId: string; model: string | null; generatedAt: string; durationMs: number; cache?: "hit" | "miss" }
}

export type HandoverRequest = {
  hotel: { id: string; name: string; timezone: string }
  events: unknown[]
  proseText: string
  morningDate: string
}

export type Sample = Omit<HandoverRequest, "morningDate"> & { mornings: string[] }
export type FieldIssue = { path: string; message: string }

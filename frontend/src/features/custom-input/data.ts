// Reading and checking "your own data" in the browser. Rules mirror the server's schema so most
// problems show on the row before anything is sent; the server stays the source of truth.

export type HotelInfo = { id: string; name: string; timezone: string }
export type EventRow = {
  index: number
  id: string
  timestamp: string
  type: string
  room: string
  guest: string
  status: string
  description: string
  problems: string[]
}
export type EventsFile = { events: unknown[]; hotel: Partial<HotelInfo> | null }

const TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/

// Accepts a bare array of events or a whole export ({ hotel, events }).
export function parseEventsFile(text: string): EventsFile {
  const parsed: unknown = JSON.parse(text)
  if (Array.isArray(parsed)) return { events: parsed, hotel: null }
  if (parsed && typeof parsed === "object" && Array.isArray((parsed as { events?: unknown }).events)) {
    const o = parsed as { events: unknown[]; hotel?: Record<string, unknown> }
    const h = o.hotel
    const hotel = h && typeof h === "object" ? { id: str(h.id), name: str(h.name), timezone: str(h.timezone) } : null
    return { events: o.events, hotel }
  }
  throw new Error('expected an array of events, or an object with an "events" array')
}

function str(v: unknown): string {
  return typeof v === "string" ? v : ""
}

export function eventRows(events: unknown[]): EventRow[] {
  const seen = new Map<string, number>()
  return events.map((raw, index) => {
    const e = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
    const problems: string[] = []
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) problems.push("not an object")
    for (const key of ["id", "timestamp", "type", "description", "status"]) {
      if (typeof e[key] !== "string") problems.push(`${key} is missing or not text`)
    }
    for (const key of ["room", "guest"]) {
      if (e[key] !== undefined && e[key] !== null && typeof e[key] !== "string") problems.push(`${key} must be text or null`)
    }
    const timestamp = str(e.timestamp)
    if (timestamp && !TIMESTAMP_RE.test(timestamp)) problems.push("timestamp needs a date, time and UTC offset, e.g. 2026-05-29T23:40:00+08:00")
    const id = str(e.id)
    if (id && seen.has(id)) problems.push(`id "${id}" is also used by row ${seen.get(id)! + 1}`)
    if (id && !seen.has(id)) seen.set(id, index)
    return { index, id, timestamp, type: str(e.type), room: str(e.room), guest: str(e.guest), status: str(e.status), description: str(e.description), problems }
  })
}

// "2026-05-30T00:45:00+08:00" → "30 May 00:45", as written (the entry's own offset).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export function rowTime(timestamp: string): string {
  const m = TIMESTAMP_RE.exec(timestamp)
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[4]}:${m[5]}` : timestamp || "–"
}

// Latest morning that has entries, with the same 07:00 rule as the server.
export function latestMorning(rows: EventRow[], timezone: string): string | null {
  const offset = /^([+-])(\d{2}):(\d{2})$/.exec(timezone)
  if (!offset) return null
  const minutes = (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3]))
  let best: string | null = null
  for (const r of rows) {
    if (r.problems.length || !TIMESTAMP_RE.test(r.timestamp)) continue
    const local = Date.parse(r.timestamp) + minutes * 60_000
    const day = Math.floor(local / 86_400_000) * 86_400_000
    const morning = new Date(local - day <= 7 * 3_600_000 ? day : day + 86_400_000).toISOString().slice(0, 10)
    if (!best || morning > best) best = morning
  }
  return best
}

export function sizeLabel(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

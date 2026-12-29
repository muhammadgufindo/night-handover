const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

// Dates are shown as written in the hotel's own offset, never converted to the viewer's zone.
function parts(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso)
  if (!m) return null
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return { day: date.getUTCDate(), month: MONTHS[date.getUTCMonth()], weekday: WEEKDAYS[date.getUTCDay()], time: m[4] ? `${m[4]}:${m[5]}` : null }
}

export function dayLabel(date: string): string {
  const p = parts(date)
  return p ? `${p.weekday} ${p.day} ${p.month}` : date
}

export function stamp(iso: string): string {
  const p = parts(iso)
  return p ? `${p.weekday} ${p.day} ${p.month}, ${p.time}` : iso
}

// "Sat 30 May 2026 05:15" → "05:15"; the time of the last entry is what the header shows.
export function clock(human: string): string {
  return /(\d{2}:\d{2})$/.exec(human)?.[1] ?? human
}

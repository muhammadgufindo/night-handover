import type { HotelEvent, Source } from "./item.ts"

const DAY_MS = 86_400_000
const SHIFT_END_HOUR = 7

export function offsetMinutes(timezone: string): number {
  const sign = timezone.startsWith("-") ? -1 : 1
  const [h, m] = timezone.slice(1).split(":").map(Number) as [number, number]
  return sign * (h * 60 + m)
}

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function dateMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`)
}

export function addDays(date: string, days: number): string {
  return isoDate(dateMs(date) + days * DAY_MS)
}

// The shift that ends on `morning` runs from 07:00 the day before (exclusive) to 07:00 on
// `morning` (inclusive), both in the hotel's timezone.
export function shiftWindow(morning: string, timezone: string): { start: string; end: string; startMs: number; endMs: number } {
  const endMs = dateMs(morning) + SHIFT_END_HOUR * 3_600_000 - offsetMinutes(timezone) * 60_000
  const startMs = endMs - DAY_MS
  return { start: localIso(startMs, timezone), end: localIso(endMs, timezone), startMs, endMs }
}

export function shiftMorningOf(timestamp: string, timezone: string): string {
  const local = Date.parse(timestamp) + offsetMinutes(timezone) * 60_000
  const dayStart = Math.floor(local / DAY_MS) * DAY_MS
  return local - dayStart <= SHIFT_END_HOUR * 3_600_000 ? isoDate(dayStart) : isoDate(dayStart + DAY_MS)
}

export function localIso(ms: number, timezone: string): string {
  return new Date(ms + offsetMinutes(timezone) * 60_000).toISOString().slice(0, 19) + timezone
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// "Fri 29 May 2026 00:10" in the hotel's timezone: what the model and the manager read.
export function humanTime(timestamp: string, timezone: string): string {
  const d = new Date(Date.parse(timestamp) + offsetMinutes(timezone) * 60_000)
  const hh = String(d.getUTCHours()).padStart(2, "0")
  const mm = String(d.getUTCMinutes()).padStart(2, "0")
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${hh}:${mm}`
}

export function humanDate(date: string): string {
  const d = new Date(dateMs(date))
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

export function eventSources(events: HotelEvent[], timezone: string): Source[] {
  return events.map((event) => ({
    id: event.id,
    kind: "event",
    text: event.description,
    loggedAt: event.timestamp,
    shiftMorning: shiftMorningOf(event.timestamp, timezone),
    room: event.room ?? null,
    guest: event.guest ?? null,
    type: event.type,
    status: event.status,
  }))
}

// ---------------------------------------------------------------------------------------------
// Prose log
//
// The prose log is split deterministically, so every excerpt is a verbatim slice of the input
// and gets a stable ID. Night headings ("Night of Wed 27 May → morning Thu 28 May") place the
// excerpts under them in a shift. Text that cannot be placed is kept, marked undated, and warned
// about; it is never silently moved to the requested morning.

const MONTH_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?"
const DATE_PATTERNS: { re: RegExp; parse: (m: RegExpExecArray) => { day: number; month: number; year?: number } }[] = [
  { re: /\b(\d{4})-(\d{2})-(\d{2})\b/gi, parse: (m) => ({ year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }) },
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}(?:\\s+(\\d{4}))?`, "gi"),
    parse: (m) => ({ day: Number(m[1]), month: monthIndex(m[2]!), year: m[3] ? Number(m[3]) : undefined }),
  },
  {
    re: new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, "gi"),
    parse: (m) => ({ month: monthIndex(m[1]!), day: Number(m[2]), year: m[3] ? Number(m[3]) : undefined }),
  },
]

function monthIndex(name: string): number {
  return ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(name.slice(0, 3).toLowerCase()) + 1
}

type FoundDate = { index: number; date: string; weekday: string | null }

function findDates(heading: string, referenceDate: string): FoundDate[] {
  const found: FoundDate[] = []
  const refYear = Number(referenceDate.slice(0, 4))
  for (const pattern of DATE_PATTERNS) {
    for (const m of heading.matchAll(pattern.re)) {
      const { day, month, year } = pattern.parse(m as RegExpExecArray)
      if (month < 1 || day < 1 || day > 31) continue
      // A heading without a year belongs to the year that keeps it on or before the requested
      // morning (a log from late December read in early January is last year's).
      let y = year ?? refYear
      let date = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
      if (!year && dateMs(date) > dateMs(referenceDate) + 31 * DAY_MS) {
        y -= 1
        date = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
      }
      if (Number.isNaN(dateMs(date)) || isoDate(dateMs(date)) !== date) continue
      const before = heading.slice(Math.max(0, (m.index ?? 0) - 5), m.index).match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s*$/i)
      found.push({ index: m.index ?? 0, date, weekday: before ? before[1]!.slice(0, 3).toLowerCase() : null })
    }
  }
  // Overlapping matches ("27 May" inside "May 27"): keep the first per position.
  return found.sort((a, b) => a.index - b.index).filter((d, i, all) => i === 0 || d.index - all[i - 1]!.index > 3)
}

export type NightHeading = { morning: string | null; problem?: string }

export function parseNightHeading(heading: string, referenceDate: string): NightHeading {
  const dates = findDates(heading, referenceDate)
  if (dates.length === 0) return { morning: null }
  const morningAt = heading.search(/\bmorning\b/i)
  let morning: string | null = null
  if (morningAt >= 0) morning = dates.find((d) => d.index > morningAt)?.date ?? null
  if (!morning && dates.length >= 2) morning = dates[dates.length - 1]!.date
  if (!morning && /\bnight\b/i.test(heading)) morning = addDays(dates[0]!.date, 1)
  if (!morning) return { morning: null, problem: `cannot tell which morning the heading "${heading}" refers to` }
  for (const d of dates) {
    if (d.weekday && d.weekday !== WEEKDAYS[new Date(dateMs(d.date)).getUTCDay()]!.toLowerCase()) {
      return { morning, problem: `heading "${heading}" names a weekday that does not match ${d.date}` }
    }
  }
  return { morning }
}

const HEADING_RE = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/
const BULLET_RE = /^\s*(?:[-*•]|\d+[.)])\s+/
const RULE_RE = /^\s*([-*_])(\s*\1){2,}\s*$/

export type ProseParse = {
  sources: Source[]
  sections: { heading: string; morning: string | null; excerpts: number; problem?: string }[]
  preambleChars: number
}

export function parseProse(text: string, referenceDate: string): ProseParse {
  const lines = text.split(/\r?\n/)
  const headings = lines.map((line, i) => ({ i, m: HEADING_RE.exec(line) })).filter((h) => h.m)
  const nights = headings
    .map((h) => ({ line: h.i, heading: h.m![1]!, ...parseNightHeading(h.m![1]!, referenceDate) }))
    .filter((h) => h.morning || h.problem)

  // No night headings at all: the whole log is one section that cannot be placed in time.
  const sections = nights.length > 0
    ? nights.map((n, k) => ({ heading: n.heading, morning: n.morning, problem: n.problem, from: n.line + 1, to: nights[k + 1]?.line ?? lines.length }))
    : [{ heading: "", morning: null, problem: text.trim() ? "the prose log has no night heading with a date" : undefined, from: 0, to: lines.length }]

  const preambleChars = nights.length > 0 ? lines.slice(0, nights[0]!.line).join("\n").trim().length : 0
  const sources: Source[] = []
  const counters = new Map<string, number>()
  const result: ProseParse["sections"] = []

  for (const section of sections) {
    const excerpts: string[] = []
    let current: string[] = []
    const flush = () => {
      const excerpt = current.join("\n").trim()
      if (excerpt) excerpts.push(excerpt)
      current = []
    }
    for (const line of lines.slice(section.from, section.to)) {
      if (!line.trim() || RULE_RE.test(line) || HEADING_RE.test(line)) {
        flush()
        continue
      }
      if (BULLET_RE.test(line)) {
        flush()
        current.push(line.replace(BULLET_RE, ""))
        continue
      }
      current.push(line.trim())
    }
    flush()

    const prefix = `prose-${section.morning ?? "undated"}`
    for (const excerpt of excerpts) {
      const n = (counters.get(prefix) ?? 0) + 1
      counters.set(prefix, n)
      sources.push({
        id: `${prefix}-${String(n).padStart(2, "0")}`,
        kind: "prose",
        text: excerpt,
        loggedAt: null,
        shiftMorning: section.morning,
        section: section.heading || undefined,
      })
    }
    result.push({ heading: section.heading, morning: section.morning, excerpts: excerpts.length, problem: section.problem })
  }
  return { sources, sections: result, preambleChars }
}

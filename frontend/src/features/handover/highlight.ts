// Splits source text into plain and highlighted runs for the quoted evidence. The result is
// rendered as text nodes, so source text containing HTML stays text.
export type Run = { text: string; mark: boolean }

export function highlight(text: string, quotes: string[]): Run[] {
  const lower = text.toLowerCase()
  const ranges: [number, number][] = []
  for (const quote of quotes) {
    for (const part of quote.split(/\s*(?:\.\.\.|…)\s*/)) {
      const needle = part.trim().replace(/^["'“]+|["'”]+$/g, "").toLowerCase()
      if (needle.length < 2) continue
      const at = lower.indexOf(needle)
      if (at >= 0) ranges.push([at, at + needle.length])
    }
  }
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([...r])
  }
  const runs: Run[] = []
  let pos = 0
  for (const [start, end] of merged) {
    if (start > pos) runs.push({ text: text.slice(pos, start), mark: false })
    runs.push({ text: text.slice(start, end), mark: true })
    pos = end
  }
  if (pos < text.length) runs.push({ text: text.slice(pos), mark: false })
  return runs
}

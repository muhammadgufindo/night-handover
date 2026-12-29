import { TriangleAlert } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { rowTime, type EventRow } from "../data"

const STATUS_TONE: Record<string, "tomato" | "butter" | "pine"> = { unresolved: "tomato", pending: "butter", resolved: "pine" }

// The events as a manager would read them, one row per entry, problems on the row itself.
export function EventsTable(props: { rows: EventRow[]; serverProblems: Map<number, string[]> }) {
  return (
    <div className="overflow-hidden rounded-tile border border-line bg-float">
      <div className="max-h-[420px] overflow-auto">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-solid text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Time</th>
              <th className="px-3 py-2.5 font-semibold">Room</th>
              <th className="px-3 py-2.5 font-semibold">Type</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {props.rows.map((row) => {
              const problems = [...row.problems, ...(props.serverProblems.get(row.index) ?? [])]
              return (
                <tr key={row.index} id={`event-row-${row.index}`} className={cn("align-top", problems.length > 0 && "bg-tomato/5")}>
                  <td className={cn("border-l-4 px-4 py-2.5 whitespace-nowrap tabular-nums", problems.length ? "border-tomato" : "border-transparent")}>{rowTime(row.timestamp)}</td>
                  <td className="px-3 py-2.5">{row.room || "–"}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{row.type.replace(/_/g, " ") || "–"}</td>
                  <td className="px-3 py-2.5">{row.status ? <Badge variant={STATUS_TONE[row.status] ?? "default"}>{row.status}</Badge> : "–"}</td>
                  <td className="px-3 py-2.5">
                    {/* Rendered as text: entries containing HTML stay visible as typed. */}
                    <p className="line-clamp-2 text-muted-foreground" title={row.description}>
                      {row.description || "–"}
                    </p>
                    {problems.map((p, i) => (
                      <p key={i} className="mt-1 flex items-start gap-1.5 text-tomato">
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                        Row {row.index + 1}: {p}
                      </p>
                    ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

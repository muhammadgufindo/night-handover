import { TriangleAlert } from "lucide-react"

import type { Handover } from "@/lib/types"

// One section message above the list (Atlassian): what to double-check, scaled to the page.
// Per-item details live on the item's lozenges and in its evidence sheet.
export function QualityMessage(props: { handover: Handover }) {
  const flags = props.handover.items.flatMap((i) => i.flags.map((f) => f.kind))
  const count = (kind: string) => flags.filter((k) => k === kind).length
  const counts = [
    { n: count("contradiction"), label: "contradiction" },
    { n: count("instruction_in_data"), label: "instruction in data" },
    { n: count("incomplete"), label: "incomplete entry" },
    { n: count("ambiguous_date"), label: "unclear date" },
  ].filter((c) => c.n > 0)
  const warnings = props.handover.warnings
  if (!counts.length && !warnings.length) return null
  return (
    <section className="surface flex gap-3 p-4" aria-label="Check before acting">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-tomato" />
      <div className="grid gap-1">
        {counts.length > 0 && <p className="font-semibold">{counts.map((c) => `${c.n} ${c.label}${c.n > 1 && !c.label.endsWith("data") ? "s" : ""}`).join(" · ")}</p>}
        {warnings.map((w, i) => (
          <p key={i} className="text-[13px] text-muted-foreground">
            {w}
          </p>
        ))}
      </div>
    </section>
  )
}

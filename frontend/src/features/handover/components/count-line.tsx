import type { Handover } from "@/lib/types"

// Rapport-style figures next to the title: how much needs attention this morning.
export function CountLine(props: { handover: Handover }) {
  const items = props.handover.items
  const figures = [
    { label: "Act now", value: items.filter((i) => i.priority === "act").length, dot: "bg-tomato" },
    { label: "Pending", value: items.filter((i) => i.priority === "pending").length, dot: "bg-butter" },
    { label: "Resolved overnight", value: items.filter((i) => i.state === "newly_resolved").length, dot: "bg-pine" },
  ]
  return (
    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1">
      {figures.map((f) => (
        <div key={f.label} className="flex items-center gap-2">
          <span className={`size-2.5 rounded-full ${f.dot}`} aria-hidden="true" />
          <dd className="text-[20px] leading-none font-semibold tabular-nums">{f.value}</dd>
          <dt className="text-[13px] text-muted-foreground">{f.label}</dt>
        </div>
      ))}
    </dl>
  )
}

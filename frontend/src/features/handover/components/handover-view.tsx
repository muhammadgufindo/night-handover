import { ChevronDown } from "lucide-react"
import { useState, type ReactNode } from "react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { Handover, HandoverItem, Priority } from "@/lib/types"
import { PRIORITY } from "../labels"
import { EvidenceSheet } from "./evidence-sheet"
import { ItemCard } from "./item-card"
import { QualityMessage } from "./quality-message"

// Act now → Pending → FYI → Resolved overnight; resolved earlier and ignored entries collapsed
// (open items first, completed ones folded away: Opera traces, Flexkeeping, Cloudbeds).
export function HandoverView(props: { handover: Handover }) {
  const h = props.handover
  const [open, setOpen] = useState<{ item: HandoverItem; ref: string | null } | null>(null)
  const openItem = (item: HandoverItem, ref?: string) => setOpen({ item, ref: ref ?? null })
  const resolved = (i: HandoverItem) => i.state === "newly_resolved" || i.state === "resolved_earlier"
  const group = (p: Priority) => h.items.filter((i) => i.priority === p && !resolved(i))
  const overnight = h.items.filter((i) => i.state === "newly_resolved")
  const earlier = h.items.filter((i) => i.state === "resolved_earlier")
  const list = (items: HandoverItem[]) => items.map((item, i) => <ItemCard key={item.id} item={item} sources={h.sources} index={i} onOpen={openItem} />)

  return (
    <div className="grid gap-6">
      <QualityMessage handover={h} />
      {h.items.length === 0 && (
        <div className="surface grid place-items-center px-6 py-14 text-center">
          <h3 className="text-lg font-semibold">No handover items</h3>
        </div>
      )}
      {(["act", "pending", "fyi"] as Priority[]).map((p) =>
        group(p).length ? (
          <Section key={p} title={PRIORITY[p].label} count={group(p).length}>
            {list(group(p))}
          </Section>
        ) : null,
      )}
      {overnight.length > 0 && (
        <Section title="Resolved overnight" count={overnight.length}>
          {list(overnight)}
        </Section>
      )}
      {earlier.length > 0 && (
        <Folded title="Resolved earlier" count={earlier.length}>
          {list(earlier)}
        </Folded>
      )}
      {h.ignored.length > 0 && (
        <Folded title="Not in handover" count={h.ignored.length}>
          {h.ignored.map((entry) => (
            <div key={entry.ref} className="surface grid gap-1 p-4">
              <span className="font-mono text-xs text-faint">
                {entry.ref} · {entry.reason}
              </span>
              <p className="break-words whitespace-pre-wrap text-muted-foreground">{h.sources[entry.ref]?.text}</p>
            </div>
          ))}
        </Folded>
      )}
      <p className="text-xs text-faint">
        {h.meta.model} · {(h.meta.durationMs / 1000).toFixed(1)} s{h.meta.cache === "hit" ? " · cached" : ""} · {h.meta.requestId}
      </p>
      <EvidenceSheet
        item={open?.item ?? null}
        focusRef={open?.ref ?? null}
        sources={h.sources}
        onClose={() => setOpen(null)}
        onFocusRef={(ref) => setOpen((o) => (o ? { ...o, ref } : o))}
      />
    </div>
  )
}

function Section(props: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="flex items-center gap-2 text-[17px] font-semibold">
        {props.title}
        <span className="text-muted-foreground tabular-nums">{props.count}</span>
      </h2>
      {props.children}
    </section>
  )
}

function Folded(props: { title: string; count: number; children: ReactNode }) {
  return (
    <Collapsible className="grid gap-3">
      <CollapsibleTrigger className="group flex w-fit cursor-pointer items-center gap-2 text-[17px] font-semibold">
        {props.title}
        <span className="text-muted-foreground tabular-nums">{props.count}</span>
        <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="grid gap-3">{props.children}</CollapsibleContent>
    </Collapsible>
  )
}

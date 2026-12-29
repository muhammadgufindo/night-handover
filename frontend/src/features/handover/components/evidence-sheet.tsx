import { ArrowRight, TriangleAlert } from "lucide-react"
import { useEffect } from "react"

import { Badge } from "@/components/ui/badge"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { dayLabel } from "@/lib/format"
import type { HandoverItem, SourceView } from "@/lib/types"
import { cn } from "@/lib/utils"
import { highlight } from "../highlight"
import { FLAG, PRIORITY, STATE } from "../labels"
import { StatementList } from "./statement-list"

// The evidence behind one item: its statements, flag reasons, then every source entry as a
// timeline grouped by night, with the quoted words highlighted in the original text.
export function EvidenceSheet(props: {
  item: HandoverItem | null
  focusRef: string | null
  sources: Record<string, SourceView>
  onClose: () => void
  onFocusRef: (ref: string) => void
}) {
  const item = props.item
  useEffect(() => {
    if (!props.focusRef) return
    const id = window.setTimeout(() => document.getElementById(`source-${props.focusRef}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 250)
    return () => window.clearTimeout(id)
  }, [props.focusRef, item])

  return (
    <Sheet open={!!item} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent side="right" className="gap-0 overflow-y-auto p-0">
        {item && (
          <>
            <SheetHeader className="sticky top-0 z-10 gap-2 border-b border-line bg-solid/95 p-5 pr-16">
              <div className="flex flex-wrap gap-2">
                <Badge variant={PRIORITY[item.priority].tone}>{PRIORITY[item.priority].label}</Badge>
                <Badge variant={STATE[item.state].tone}>{STATE[item.state].label}</Badge>
              </div>
              <SheetTitle className="text-lg leading-snug font-semibold">{item.title}</SheetTitle>
              <SheetDescription className="sr-only">Evidence for this handover item</SheetDescription>
            </SheetHeader>
            <div className="grid gap-5 p-5">
              <div className="grid gap-2">
                <StatementList item={item} sources={props.sources} onOpenSource={props.onFocusRef} />
                {item.action && (
                  <p className="flex items-start gap-2 font-semibold">
                    <ArrowRight className="mt-0.5 size-4 shrink-0" />
                    {item.action}
                  </p>
                )}
              </div>
              {item.flags.length > 0 && (
                <div className="grid gap-2">
                  {item.flags.map((flag, i) => (
                    <div key={i} className="flex gap-3 rounded-2xl bg-well p-3">
                      <TriangleAlert className={cn("mt-0.5 size-4 shrink-0", FLAG[flag.kind].tone === "tomato" ? "text-tomato" : "text-foreground")} />
                      <div className="grid gap-0.5">
                        <span className="text-[13px] font-semibold">{FLAG[flag.kind].label}</span>
                        <span className="text-[13px] text-muted-foreground">{flag.note}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <Timeline item={item} sources={props.sources} focusRef={props.focusRef} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Timeline(props: { item: HandoverItem; sources: Record<string, SourceView>; focusRef: string | null }) {
  const quotes = [...props.item.evidence, ...props.item.flags.flatMap((f) => f.evidence)]
  const nights: { label: string; refs: string[] }[] = []
  for (const ref of props.item.refs) {
    const night = props.sources[ref]?.shiftMorning
    const label = night ? `Night ending ${dayLabel(night)}` : "Undated"
    const last = nights[nights.length - 1]
    if (last?.label === label) last.refs.push(ref)
    else nights.push({ label, refs: [ref] })
  }
  return (
    <section className="grid gap-4" aria-label="Sources">
      <h3 className="text-[15px] font-semibold">Sources</h3>
      {nights.map((night) => (
        <div key={night.label} className="grid gap-3">
          <span className="text-xs font-semibold tracking-wide text-faint uppercase">{night.label}</span>
          {night.refs.map((ref) => (
            <SourceCard
              key={ref}
              id={ref}
              n={props.item.refs.indexOf(ref) + 1}
              source={props.sources[ref]}
              quotes={quotes.filter((e) => e.ref === ref).map((e) => e.quote)}
              focused={props.focusRef === ref}
            />
          ))}
        </div>
      ))}
    </section>
  )
}

function SourceCard(props: { id: string; n: number; source: SourceView | undefined; quotes: string[]; focused: boolean }) {
  const s = props.source
  return (
    <article id={`source-${props.id}`} className={cn("surface grid scroll-mt-28 gap-3 p-4 transition-shadow", props.focused && "ring-2 ring-ink")}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="grid size-6 place-items-center rounded-full bg-ink text-[11px] font-bold text-on-ink">{props.n}</span>
        <span className="font-mono text-xs text-faint">{props.id}</span>
        {s && <Badge variant="soft">{s.kind === "event" ? (s.type ?? "event").replace(/_/g, " ") : "Night log"}</Badge>}
        {s?.room && <Badge variant="default">Room {s.room}</Badge>}
        {s?.status && <Badge variant="default">{s.status}</Badge>}
      </div>
      {!s ? (
        <p className="text-tomato">Source not found in this handover.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-3 text-[13px] text-muted-foreground">
            <span>{s.when}</span>
            {s.guest && <span>{s.guest}</span>}
          </div>
          {/* Text nodes only: source text that contains HTML is shown, never rendered. */}
          <p className="break-words whitespace-pre-wrap">
            {highlight(s.text, props.quotes).map((run, i) => (run.mark ? <mark key={i}>{run.text}</mark> : <span key={i}>{run.text}</span>))}
          </p>
          {s.translation && (
            <div className="grid gap-1 rounded-2xl bg-well p-3">
              <span className="text-xs font-semibold tracking-wide text-faint uppercase">Machine translation{s.language ? ` · ${s.language}` : ""}</span>
              <p className="text-[13px] text-muted-foreground">{s.translation}</p>
            </div>
          )}
        </>
      )}
    </article>
  )
}

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import type { SourceView } from "@/lib/types"

// Numbered marker after a statement (NotebookLM/Elicit pattern): hover shows the quoted words,
// click opens the evidence sheet at that source.
export function SourceMarker(props: { n: number; source: SourceView | undefined; quotes: string[]; onOpen: () => void }) {
  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              props.onOpen()
            }}
            className="mx-0.5 inline-grid size-[18px] translate-y-[-1px] place-items-center rounded-full bg-well align-middle text-[10px] font-bold text-muted-foreground tabular-nums transition-colors hover:bg-ink hover:text-on-ink focus-visible:bg-ink focus-visible:text-on-ink"
            aria-label={`Source ${props.n}`}
          />
        }
      >
        {props.n}
      </HoverCardTrigger>
      <HoverCardContent side="top" className="grid gap-1.5">
        <span className="text-xs text-faint">{props.source?.when ?? "Unknown source"}</span>
        {props.quotes.length ? (
          props.quotes.map((q, i) => (
            <p key={i} className="text-[13px]">
              “{q}”
            </p>
          ))
        ) : (
          <p className="line-clamp-4 text-[13px]">{props.source?.text}</p>
        )}
      </HoverCardContent>
    </HoverCard>
  )
}

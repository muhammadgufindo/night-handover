import type { HandoverItem, SourceView } from "@/lib/types"
import { SourceMarker } from "./source-marker"

// Statements of an item, each followed by markers numbered by the item's source order.
export function StatementList(props: { item: HandoverItem; sources: Record<string, SourceView>; onOpenSource: (ref: string) => void; className?: string }) {
  const number = (ref: string) => props.item.refs.indexOf(ref) + 1
  return (
    <p className={props.className}>
      {props.item.statements.map((st, i) => (
        <span key={i}>
          {st.text}
          {[...st.refs].sort((a, b) => number(a) - number(b)).map((ref) => (
            <SourceMarker
              key={ref}
              n={number(ref)}
              source={props.sources[ref]}
              quotes={st.evidence.filter((e) => e.ref === ref).map((e) => e.quote)}
              onOpen={() => props.onOpenSource(ref)}
            />
          ))}{" "}
        </span>
      ))}
    </p>
  )
}

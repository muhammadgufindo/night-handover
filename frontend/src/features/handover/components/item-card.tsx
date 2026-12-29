import { ArrowRight, FileText, TriangleAlert } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { HandoverItem, SourceView } from "@/lib/types"
import { cn } from "@/lib/utils"
import { CATEGORY, FLAG, PRIORITY, STATE } from "../labels"
import { StatementList } from "./statement-list"

export function ItemCard(props: { item: HandoverItem; sources: Record<string, SourceView>; index: number; onOpen: (item: HandoverItem, ref?: string) => void }) {
  const { item } = props
  const Icon = CATEGORY[item.category].icon
  return (
    <article className="surface rise relative overflow-hidden p-5 pl-6" style={{ animationDelay: `${Math.min(props.index, 10) * 35}ms` }}>
      <span className={cn("absolute inset-y-0 left-0 w-1.5", PRIORITY[item.priority].bar)} aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATE[item.state].tone}>{STATE[item.state].label}</Badge>
        <Badge variant="soft">
          <Icon />
          {CATEGORY[item.category].label}
        </Badge>
        {item.rooms.map((room) => (
          <Badge key={room} variant="default">
            Room {room}
          </Badge>
        ))}
        {item.flags.map((flag, i) => (
          <Badge key={i} variant={FLAG[flag.kind].tone}>
            <TriangleAlert />
            {FLAG[flag.kind].label}
          </Badge>
        ))}
      </div>
      <h3 className="mt-3 text-[16px] leading-snug font-semibold">{item.title}</h3>
      <StatementList item={item} sources={props.sources} onOpenSource={(ref) => props.onOpen(item, ref)} className="mt-1.5 text-muted-foreground" />
      {item.action && (
        <p className="mt-2.5 flex items-start gap-2 font-semibold">
          <ArrowRight className="mt-0.5 size-4 shrink-0" />
          <span>{item.action}</span>
        </p>
      )}
      <button
        type="button"
        onClick={() => props.onOpen(item)}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full text-[13px] text-faint transition-colors hover:text-foreground"
      >
        <FileText className="size-4" />
        View evidence · {item.refs.length} {item.refs.length === 1 ? "source" : "sources"}
      </button>
    </article>
  )
}

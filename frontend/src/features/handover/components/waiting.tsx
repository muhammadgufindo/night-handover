import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

// Skeleton shaped like the page. Generation takes 20-40 s, so after 2 s the wait is named and
// timed and can be cancelled (NN/g: long waits need an estimate and a way out).
export function Waiting(props: { elapsed: number; onCancel: () => void }) {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="Generating handover">
      {props.elapsed >= 2 && (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <span className="text-[13px] text-muted-foreground">
            Generating handover · {props.elapsed} s · usually 20–40 s
          </span>
          <Button variant="outline" size="sm" onClick={props.onCancel}>
            Cancel
          </Button>
        </div>
      )}
      <Skeleton className="h-14 w-full rounded-card bg-well" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="surface grid gap-3 p-5">
          <div className="flex gap-2">
            <Skeleton className="h-7 w-24 rounded-full bg-well" />
            <Skeleton className="h-7 w-28 rounded-full bg-well" />
          </div>
          <Skeleton className="h-5 w-1/2 bg-well" />
          <Skeleton className="h-4 w-full bg-well" />
          <Skeleton className="h-4 w-2/3 bg-well" />
        </div>
      ))}
    </div>
  )
}

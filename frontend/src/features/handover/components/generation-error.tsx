import { CircleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { ApiError } from "@/lib/api"

// The one banner on the page: a failed generation must not look like an empty handover.
export function GenerationError(props: { title: string; error?: ApiError; message?: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card bg-tomato p-5 text-on-tomato sm:flex-row sm:items-center">
      <CircleAlert className="size-5 shrink-0" />
      <div className="grid flex-1 gap-1">
        <p className="font-semibold">{props.title}</p>
        <p className="text-[13px] opacity-90">{props.message ?? props.error?.message}</p>
        {props.error?.requestId && <p className="font-mono text-xs opacity-75">{props.error.requestId}</p>}
      </div>
      <Button variant="outline" className="border-transparent bg-on-tomato text-tomato hover:bg-on-tomato/90" onClick={props.onRetry}>
        Try again
      </Button>
    </div>
  )
}

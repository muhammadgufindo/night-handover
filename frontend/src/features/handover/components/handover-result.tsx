import { useElapsed } from "@/hooks/use-elapsed"
import type { HandoverState } from "../use-handover"
import { GenerationError } from "./generation-error"
import { HandoverView } from "./handover-view"
import { Waiting } from "./waiting"

// Loading / cancelled / error / success for one generation; shared by both pages.
export function HandoverResult(props: { state: HandoverState; onCancel: () => void; onRetry: () => void }) {
  const elapsed = useElapsed(props.state.status === "loading")
  switch (props.state.status) {
    case "idle":
      return null
    case "loading":
      return <Waiting elapsed={elapsed} onCancel={props.onCancel} />
    case "cancelled":
      return <GenerationError title="Generation cancelled" message="Nothing was generated for this morning." onRetry={props.onRetry} />
    case "error":
      return <GenerationError title={props.state.error.status === 502 ? "The handover could not be generated" : "Request failed"} error={props.state.error} onRetry={props.onRetry} />
    case "ready":
      return <HandoverView handover={props.state.data} />
  }
}

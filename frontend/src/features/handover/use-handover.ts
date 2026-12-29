import { useCallback, useEffect, useRef, useState } from "react"

import { ApiError, api, isAbort } from "@/lib/api"
import type { Handover, HandoverRequest } from "@/lib/types"

export type HandoverState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "cancelled" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; data: Handover }

// Generates the handover for `input`, identified by `key`. Results are kept per key for the
// life of the tab, so switching back to a morning is instant; failures are never cached.
export function useHandover(input: HandoverRequest | null, key: string | null) {
  const [state, setState] = useState<HandoverState>({ status: "idle" })
  const [attempt, setAttempt] = useState(0)
  const cache = useRef(new Map<string, Handover>())
  const controller = useRef<AbortController | null>(null)
  const latestInput = useRef(input)
  latestInput.current = input

  useEffect(() => {
    const body = latestInput.current
    if (!key || !body) {
      setState({ status: "idle" })
      return
    }
    const hit = cache.current.get(key)
    if (hit) {
      setState({ status: "ready", data: hit })
      return
    }
    const ctrl = new AbortController()
    controller.current = ctrl
    setState({ status: "loading" })
    api
      .handover(body, ctrl.signal)
      .then((data) => {
        cache.current.set(key, data)
        setState({ status: "ready", data })
      })
      .catch((err: unknown) => {
        if (isAbort(err)) {
          if (ctrl.signal.reason === "cancel") setState({ status: "cancelled" })
          return
        }
        setState({ status: "error", error: err instanceof ApiError ? err : new ApiError("Unexpected error.", 0, null) })
      })
    return () => ctrl.abort("superseded")
  }, [key, attempt])

  const cancel = useCallback(() => controller.current?.abort("cancel"), [])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, cancel, retry }
}

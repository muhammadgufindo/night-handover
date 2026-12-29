import { useEffect, useMemo, useState } from "react"

import { ApiError, api, isAbort } from "@/lib/api"
import { clock } from "@/lib/format"
import type { HandoverRequest, Sample } from "@/lib/types"
import { CountLine } from "./components/count-line"
import { GenerationError } from "./components/generation-error"
import { HandoverResult } from "./components/handover-result"
import { MorningPicker } from "./components/morning-picker"
import { useHandover } from "./use-handover"

const SAMPLE_HOTEL = "lumen-sg"

export function HandoverPage() {
  const [sample, setSample] = useState<Sample | null>(null)
  const [sampleError, setSampleError] = useState<ApiError | null>(null)
  const [sampleAttempt, setSampleAttempt] = useState(0)
  const [morning, setMorning] = useState<string | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    setSampleError(null)
    api
      .sample(SAMPLE_HOTEL, ctrl.signal)
      .then((s) => {
        setSample(s)
        setMorning((m) => m ?? s.mornings[s.mornings.length - 1] ?? null)
      })
      .catch((err: unknown) => !isAbort(err) && setSampleError(err instanceof ApiError ? err : new ApiError("Unexpected error.", 0, null)))
    return () => ctrl.abort()
  }, [sampleAttempt])

  const input = useMemo<HandoverRequest | null>(
    () => (sample && morning ? { hotel: sample.hotel, events: sample.events, proseText: sample.proseText, morningDate: morning } : null),
    [sample, morning],
  )
  const { state, cancel, retry } = useHandover(input, input ? `sample:${morning}` : null)
  const ready = state.status === "ready" ? state.data : null

  return (
    <div className="grid gap-6">
      <header className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div className="grid">
            {sample && <span className="text-[13px] text-muted-foreground">{sample.hotel.name}</span>}
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.01em]">Night handover</h1>
          </div>
          {ready && <CountLine handover={ready} />}
        </div>
        {sample && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MorningPicker mornings={sample.mornings} value={morning} onChange={setMorning} />
            {ready?.sourcesAsOf && <span className="text-[13px] text-muted-foreground">Sources up to {clock(ready.sourcesAsOf)}</span>}
          </div>
        )}
      </header>
      {sampleError ? (
        <GenerationError title="Sample data could not be loaded" error={sampleError} onRetry={() => setSampleAttempt((n) => n + 1)} />
      ) : (
        <HandoverResult state={sample ? state : { status: "loading" }} onCancel={cancel} onRetry={retry} />
      )}
    </div>
  )
}

import { createHash } from "node:crypto"

import type { HandoverRequest, HandoverResponse } from "./item.ts"
import { SYSTEM_PROMPT } from "./llm.ts"

// Same input + same prompt = same handover. Caching it saves 20-60 s and model quota when a
// manager flips between mornings, and concurrent identical requests share one generation.
// Responses say whether they came from the cache (meta.cache); ?fresh=1 bypasses it.
const TTL_MS = 6 * 60 * 60 * 1000
const MAX_ENTRIES = 200
const PROMPT_VERSION = createHash("sha256").update(SYSTEM_PROMPT).digest("hex").slice(0, 12)

const done = new Map<string, { at: number; value: HandoverResponse }>()
const running = new Map<string, Promise<HandoverResponse>>()

export function cacheKey(req: HandoverRequest): string {
  // Only the hotel fields the pipeline reads: extra fields (e.g. room count) must not split the cache.
  const hotel = { id: req.hotel.id, name: req.hotel.name, timezone: req.hotel.timezone }
  return createHash("sha256").update(JSON.stringify([PROMPT_VERSION, hotel, req.events, req.proseText, req.morningDate])).digest("hex")
}

export async function cached(key: string, fresh: boolean, build: () => Promise<HandoverResponse>): Promise<{ value: HandoverResponse; hit: boolean }> {
  const hit = done.get(key)
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return { value: hit.value, hit: true }
  const inFlight = running.get(key)
  if (inFlight) return { value: await inFlight, hit: true }
  const promise = build()
  running.set(key, promise)
  try {
    const value = await promise
    done.set(key, { at: Date.now(), value })
    if (done.size > MAX_ENTRIES) done.delete(done.keys().next().value!)
    return { value, hit: false }
  } finally {
    running.delete(key)
  }
}

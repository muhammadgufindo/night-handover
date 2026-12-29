import type { Context } from "hono"

import { InputError } from "../../commons/errors.ts"
import type { Logger } from "../../commons/logger.ts"
import { errorBody } from "../../commons/response.ts"
import { handoverRequestSchema } from "./item.ts"
import { GenerationError, type Generate } from "./llm.ts"
import { cacheKey, cached } from "./cache.ts"
import { buildHandover } from "./usecase.ts"

export function handoverHandler(deps: { log: Logger; generate: Generate | null; model: string | null }) {
  return async (c: Context) => {
    const requestId = c.get("requestId") as string
    let raw: unknown
    try {
      raw = JSON.parse(await c.req.text())
    } catch {
      deps.log.warn("request.rejected", { requestId, reason: "malformed JSON" })
      return c.json(errorBody("INVALID_JSON", "Request body is not valid JSON", requestId), 400)
    }
    const parsed = handoverRequestSchema.safeParse(raw)
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
      deps.log.warn("request.rejected", { requestId, reason: "validation", details: details.slice(0, 20) })
      return c.json(errorBody("VALIDATION_ERROR", "Request is invalid", requestId, details), 400)
    }
    const req = parsed.data
    const log = deps.log.child({ requestId, hotelId: req.hotel.id, morningDate: req.morningDate })
    log.info("request.received", { events: req.events.length, proseChars: req.proseText.length })
    try {
      const fresh = c.req.query("fresh") === "1"
      const key = cacheKey(req)
      const { value, hit } = await cached(key, fresh, () => buildHandover(req, { requestId, log, generate: deps.generate, model: deps.model }))
      if (hit) log.info("cache.hit", { key: key.slice(0, 16), generatedBy: value.meta.requestId })
      return c.json({ ...value, meta: { ...value.meta, cache: hit ? "hit" : "miss" } })
    } catch (err) {
      if (err instanceof InputError) {
        log.warn("request.rejected", { reason: err.message, details: err.details })
        return c.json(errorBody("VALIDATION_ERROR", err.message, requestId, err.details), 422)
      }
      if (err instanceof GenerationError) {
        // Not a 200 with an empty list: a failed generation must not look like a quiet night.
        return c.json(errorBody("GENERATION_FAILED", "The handover could not be generated. Retry, and check the logs for this requestId if it keeps failing.", requestId), 502)
      }
      log.error("handover.crashed", { error: err instanceof Error ? err.message : String(err) })
      return c.json(errorBody("INTERNAL_ERROR", "Unexpected error", requestId), 500)
    }
  }
}

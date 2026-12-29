import { randomUUID } from "node:crypto"
import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { secureHeaders } from "hono/secure-headers"
import { serveStatic } from "@hono/node-server/serve-static"

import type { Logger } from "./commons/logger.ts"
import { errorBody } from "./commons/response.ts"
import { handoverHandler } from "./pkg/handover/handler.ts"
import type { Generate } from "./pkg/handover/llm.ts"
import { sampleHandler } from "./pkg/samples/handler.ts"

export function createApp(deps: { log: Logger; generate: Generate | null; model: string | null; dataDir: string; staticDir?: string }) {
  const app = new Hono<{ Variables: { requestId: string } }>()
  app.use(secureHeaders())
  app.use(async (c, next) => {
    const requestId = randomUUID()
    c.set("requestId", requestId)
    c.header("x-request-id", requestId)
    const t0 = Date.now()
    await next()
    deps.log.info("http", { requestId, method: c.req.method, path: c.req.path, status: c.res.status, ms: Date.now() - t0 })
  })
  app.onError((err, c) => {
    deps.log.error("http.crashed", { requestId: c.get("requestId"), error: err.message })
    return c.json(errorBody("INTERNAL_ERROR", "Unexpected error", c.get("requestId")), 500)
  })

  app.get("/healthz", (c) => c.json({ ok: true, model: deps.model }))
  app.get("/samples/:hotel", sampleHandler(deps.dataDir))
  app.post(
    "/handover",
    bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json(errorBody("PAYLOAD_TOO_LARGE", "Body exceeds 1 MB", c.get("requestId")), 413) }),
    handoverHandler(deps),
  )
  if (deps.staticDir) {
    app.use("/*", serveStatic({ root: deps.staticDir }))
    app.get("*", serveStatic({ root: deps.staticDir, path: "index.html" }))
  }
  return app
}

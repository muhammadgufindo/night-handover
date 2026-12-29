import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { serve } from "@hono/node-server"

import { createApp } from "./app.ts"
import { createLogger } from "./commons/logger.ts"
import { geminiGenerate } from "./pkg/handover/llm.ts"

const log = createLogger({ service: "night-handover" })
const apiKey = process.env.GEMINI_API_KEY ?? ""
const models = (process.env.GEMINI_MODELS || "gemini-3.5-flash-lite,gemini-3.5-flash,gemini-3.6-flash").split(",").map((m) => m.trim()).filter(Boolean)
const model = models.join(",")
const port = Number(process.env.PORT || 8395)
const dataDir = process.env.DATA_DIR || fileURLToPath(new URL("../../data", import.meta.url))
const staticDir = process.env.STATIC_DIR || fileURLToPath(new URL("../../frontend/dist", import.meta.url))

if (!apiKey) {
  log.error("config.invalid", { reason: "GEMINI_API_KEY is not set" })
  process.exit(1)
}

const app = createApp({ log, generate: geminiGenerate(apiKey, models), model, dataDir, staticDir: existsSync(staticDir) ? staticDir : undefined })
const server = serve({ fetch: app.fetch, port, hostname: process.env.HOST || "0.0.0.0" }, (info) => log.info("server.started", { port: info.port, model }))

// Warm the cache for the sample mornings so the browser view opens without waiting on the model.
// Sequential, one model call at a time, to stay inside the API rate limit.
if (process.env.PREWARM_SAMPLE !== "0") {
  void (async () => {
    try {
      const sample = (await (await app.request("/samples/lumen-sg")).json()) as { hotel: { id: string; name: string; timezone: string }; events: unknown[]; proseText: string; mornings: string[] }
      let pending = [...sample.mornings].reverse()
      for (let round = 1; round <= 3 && pending.length; round++) {
        if (round > 1) await new Promise((resolve) => setTimeout(resolve, 60_000))
        const failed: string[] = []
        for (const morningDate of pending) {
          const body = JSON.stringify({ hotel: { id: sample.hotel.id, name: sample.hotel.name, timezone: sample.hotel.timezone }, events: sample.events, proseText: sample.proseText, morningDate })
          const res = await app.request("/handover", { method: "POST", headers: { "content-type": "application/json" }, body })
          log.info("prewarm", { morningDate, status: res.status, round })
          if (res.status !== 200) failed.push(morningDate)
        }
        pending = failed
      }
    } catch (err) {
      log.warn("prewarm.failed", { error: err instanceof Error ? err.message : String(err) })
    }
  })()
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    log.info("server.stopping", { signal })
    server.close(() => process.exit(0))
  })
}

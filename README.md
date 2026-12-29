# Night Handover

Builds the 07:00 handover for a hotel's morning manager from structured front-desk events and
free-text night logs (any language). Action first, every sentence marked with the entries it
rests on, anything the checker cannot verify shown exactly as logged.

- **Browser view:** https://vouch-handover.anaverse.biz.id (Handover · Custom input)
- **API:** `POST https://vouch-handover.anaverse.biz.id/handover`
- Agreed design: [docs/design.md](docs/design.md) · decisions and limits: [DECISIONS.md](DECISIONS.md) ·
  agent rules: [AGENTS.md](AGENTS.md)

## Try it

```bash
# The brief's sample, 30 May morning (needs jq)
curl -s https://raw.githubusercontent.com/muhammadgufindo/night-handover/main/data/events.json -o events.json
curl -s https://raw.githubusercontent.com/muhammadgufindo/night-handover/main/data/night-logs.md -o night-logs.md
jq -n --slurpfile e events.json --rawfile p night-logs.md \
  '{hotel: ($e[0].hotel | {id, name, timezone}), events: $e[0].events, proseText: $p, morningDate: "2026-05-30"}' \
  | curl -s -X POST https://vouch-handover.anaverse.biz.id/handover -H 'content-type: application/json' --data @-

# Empty feed → a warning, not "all clear"
curl -s -X POST https://vouch-handover.anaverse.biz.id/handover -H 'content-type: application/json' \
  -d '{"hotel":{"id":"lumen-sg","name":"Lumen Boutique Hotel","timezone":"+08:00"},"events":[],"proseText":"","morningDate":"2026-05-30"}'
```

A fresh generation takes about 20–60 s. Identical input is served from an in-memory cache
(`meta.cache: "hit"`); add `?fresh=1` to force a new generation, e.g. to compare runs.

### Response (fields beyond the brief's are additive)

```jsonc
{
  "morningDate": "2026-05-30",
  "shift": { "start": "2026-05-29T07:00:00+08:00", "end": "2026-05-30T07:00:00+08:00" },
  "sourcesAsOf": "Sat 30 May 2026 05:15",
  "items": [{
    "id": "item-evt_0010",
    "title": "Room 312 no-show charge disputed",
    "text": "… Next: Investigate the guest's cancellation claim …",   // statements + action
    "statements": [{ "text": "…", "refs": ["evt_0012"], "evidence": [{ "ref": "evt_0012", "quote": "disputes the charge" }] }],
    "action": "Investigate the cancellation claim before confirming or reversing the charge.",
    "priority": "act",               // act | pending | fyi
    "state": "still_open",           // still_open | newly_resolved | new_tonight | resolved_earlier
    "category": "payment",
    "rooms": ["312"],
    "refs": ["evt_0010", "prose-2026-05-28-06", "evt_0012"],
    "evidence": [ … ],
    "flags": [{ "kind": "contradiction", "note": "…", "refs": [ … ], "evidence": [ … ] }]
  }],
  "sources": { "evt_0010": { "text": "…original…", "when": "Wed 27 May 2026 02:30", "kind": "event", "room": "312", "status": "unresolved" } },
  "ignored": [{ "ref": "prose-2026-05-28-03", "reason": "no operational content" }],
  "warnings": [ … ],
  "meta": { "requestId": "…", "model": "gemini-3.5-flash-lite", "durationMs": 21000, "cache": "miss" }
}
```

Errors: `400` malformed JSON / invalid date, timestamp (must carry an offset) or field type
(`details` lists each path), `422` duplicate event ids, `413` body over 1 MB, `502` generation
failed (never an empty 200). Every response has `x-request-id`.

## Run locally

Node 24+ and Bun.

```bash
cp .env.example .env              # GEMINI_API_KEY, GEMINI_MODELS
cd frontend && bun install && bun run build && cd ..
cd backend && bun install
bun run dev                       # http://localhost:8395 (API + built UI); PREWARM_SAMPLE=0 to skip warm-up
bun run test                      # focused tests, no network
bun run check:sample              # real model: asserts the 29 and 30 May handovers
```

UI with hot reload: `cd frontend && bun run dev` (http://localhost:3120, proxies the API).

## Layout

```
backend/src/pkg/handover/
  item.ts      request schema (zod), response types
  sources.ts   shift windows, event normalization, prose log parser
  llm.ts       prompt, JSON schema, Gemini client with model fallback
  verify.ts    grounding checks: quotes, numbers and day words per statement, instructions, relative dates
  usecase.ts   normalize → window → draft → verify → state/priority → response
  cache.ts     memoized generations (exact input + prompt version)
  handler.ts   HTTP
backend/test/          node --test
backend/scripts/       live check against the real model
frontend/src/features/handover/       page, item cards, evidence sheet, data hook
frontend/src/features/custom-input/   form for your own input
frontend/src/components/ui/           shadcn/ui primitives in the Juala style
deploy/                docker compose for the server
```

## Deployment

Docker on one host (`deploy/compose.yaml`, 127.0.0.1:8395) behind a Cloudflare tunnel. Logs are
JSON lines: `docker logs night-handover-app-1 | grep <requestId>`.

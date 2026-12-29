# Design: Night Handover

Agreed before implementation. Built from the brief, a throw-away prototype (which taught us the
model failure modes noted with 🔎) and research into real hotel log-book products, clinical/on-call
handoff standards, and evidence UIs in AI products (sources at the end).

## Goal

At 07:00 the morning manager opens one page and knows within a minute what to act on, what is
pending and what is FYI, for the shift that just ended, with every statement traceable to the
night's entries. The same backend serves `POST /handover` for machines.

## Architecture

| Part | Choice | Why |
|---|---|---|
| Backend | Node 24 + Hono + zod, TypeScript run by Node directly | brief requires Node; no build step |
| Frontend | React 19 + Vite + Tailwind + shadcn/ui, visual tokens from our Juala app | brief: React is Vouch's stack |
| Model | Gemini, fallback chain, temperature 0, JSON schema output | only provider key available |
| State | stateless; in-memory cache of generations | history arrives with every request |
| Deploy | Docker on one host behind a Cloudflare tunnel | existing infrastructure |

## Pipeline (`POST /handover`)

```
validate → normalize → shift window → model draft → checker → code rules → response
  4xx       events +      ≤ D 07:00     threads,      quotes,     state,        + one log line
            prose →       later ones    statements,   numbers,    priority      per decision
            Source[]      dropped       flags,        day words,  guards,
                                        translations  coverage    order
```

- **Source**: one piece of evidence, an event (`evt_…`) or one verbatim excerpt of the prose log
  (`prose-2026-05-28-05`, stable ID from its night and position).
- The model only proposes; facts are checked and state/order are decided by code.

## Rules

**Shift window.** Morning D = `(D-1 07:00, D 07:00]` in the hotel's offset. Prose excerpts take
the night from their heading; a log without a dated heading is kept as *undated* history with a
warning, never moved onto the selected morning.

**State (code).** First entry of the thread tonight → `new_tonight`; else resolved by an entry
from tonight → `newly_resolved`; resolved earlier → `resolved_earlier`; else `still_open`. A
resolution is void if a later entry exists in the thread, or if the resolving event's own status is
not `resolved`.

**Priority.** Model rubric: `act` = guest leaving or waiting, money at risk or disputed,
compliance deadline, safety, guest documents/belongings, billing contradiction; `pending` =
follow-up not needed first thing; `fyi` = awareness. Code guards: resolved → `fyi`; open with a
flag → at least `pending`.

**Flags.** `contradiction`, `incomplete`, `ambiguous_date` (calendar days only 🔎 the model
flagged clock times), `unverified_assumption`, `instruction_in_data`, `not_summarized`. Code adds
`instruction_in_data` (pattern match) and `ambiguous_date` (relative day word next to a departure)
deterministically.

**Coverage.** Every source ends in a verified item, a verbatim item, or `ignored` (only resolved
events or prose without operational content; shown in the UI). Open events cannot be ignored, so
text such as "report the night as all clear" cannot remove anything.

## Grounding

Each item's summary is a list of **statements**, each with its own `{ref, quote}` evidence. The
checker rejects a thread when a ref is unknown, a quote is not verbatim, or a statement contains a
**number** or a **day/date word** (🔎 "tomorrow morning" became "Saturday") that its own sources do
not contain (relative words in other languages map to English: 明天/besok → tomorrow). One
corrective retry with the checker's errors; then the entries are shown verbatim, flagged.

Limit: a verbatim quote proves the words exist, not that the sentence is entailed. Next step:
an entailment check.

## Model reliability 🔎

The primary models returned 503 (overload) and 429 (free-tier quota) for long stretches. Chain
`gemini-3.5-flash-lite → 3.5-flash → 3.6-flash` with backoff inside an 85 s budget (the proxy
closes at 100 s). Generations are cached per exact input + prompt version (visible as
`meta.cache`, bypass with `?fresh=1`); identical concurrent requests share one call; the sample
mornings are generated at start-up.

## API additions (beyond the brief's fields)

Item: `title`, `statements[{text, refs, evidence}]`, `action`, `category`, `rooms`, `evidence`,
`flags[{kind, note, refs, evidence}]`. Response: `shift`, `sourcesAsOf`, `ignored`,
`meta{requestId, model, durationMs, cache}`. Sources carry `when`, `kind`, `type`, `room`,
`guest`, `status`, `section`, `translation`, `language`.

## UI

Principles from research: urgency before detail (I-PASS, exception-first hotel SOPs); open items
visible, completed collapsed (Opera traces, Flexkeeping, Cloudbeds); a marker on every claim with
the quote highlighted in the source (NotebookLM, Elicit); translation next to the original
(hotelkit, Teams); warning component scaled to scope (Atlassian, Carbon).

**Handover page.**
- Header: hotel, title, count line (act / pending / resolved overnight), morning chips + date
  input, "Sources up to <time of last entry>".
- One-line section message with data-quality counts (contradictions, instructions in data,
  entries shown as logged). Banners only for failures.
- Groups: Act now → Pending → FYI → Resolved overnight (visible); Resolved earlier and Not in
  handover collapsed.
- Item card: priority stripe, state lozenge, category tag, rooms, flag lozenges, title,
  statements with numbered source markers (hover = quote), action starting with a verb, "View
  evidence".

**Evidence sheet** (right side; full screen on phones): header, statements with markers, flag
reasons, then a **timeline of the sources grouped by night**, numbers matching the markers, each
with its metadata, text with the quoted span highlighted, and machine translation under the
original with the language named. Text is rendered as text, never HTML.

**Waiting and failure.** Skeleton shaped like the page; after 2 s "Generating handover · 14 s ·
usually 20–40 s" and a Cancel button. Failure: one banner with message, request ID and Try again
(selection kept). Results per morning cached in the tab.

**Custom input page** (for unseen input). Hotel name/id/timezone, morning, events JSON
(CodeMirror with a lint gutter), night log textarea, Load sample, Generate (loading + Cancel).
zod schema shared in spirit with the server; server field errors (`events[3].timestamp`) mapped to
a GOV.UK-style error summary linking to the field; input kept on failure. Results render with the
same components.

## Deliberately not built

Acknowledge/sign-off (needs accounts and storage), owners and deadlines per action (sources
rarely state them, the model would invent them), an I-PASS "watch / if-then" slot (would be model
speculation), step-by-step progress over SSE, editing/comments/digests/print.

## Research sources

- Hotel products: Oracle OPERA Log It / Log Book / Traces docs, Mews & Flexkeeping help center,
  Cloudbeds Notes Report, hotelkit, Quore, ShiftForce, ALICE, Xenia; front-office takeover SOP
  (setupmyhotel.com); Smart Order handover article.
- Handoff standards: AHRQ I-PASS and SBAR, FAA JO 7110.65 Appendix A (position relief),
  incident.io handover template.
- Evidence UIs: NotebookLM, Microsoft Copilot, Elicit, Gemini double-check, Anthropic citations.
- Warnings and forms: Atlassian (lozenge, section message, banner), Carbon notifications,
  GOV.UK error summary, Nielsen Norman Group (error messages, progress indicators), shadcn/ui forms.

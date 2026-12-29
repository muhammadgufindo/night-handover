# DECISIONS

## Time

29 Dec 2026, one sitting, times in WIB (UTC+7):

- 16:39–17:10: throw-away prototype to learn how the model fails on this data. Kept private, not
  in this repo.
- 17:10–17:27: design. Research into real hotel log-book products, handoff standards and evidence
  UIs, written up as [docs/design.md](docs/design.md) and agreed before any code (first commit).
- 17:27–18:00: this build.
- 18:00–18:45: waiting for model capacity (free-tier key, see below) and verifying the 29 and 30
  May handovers on the deployed URL. The only change in this window was this file.

That is about 2 h in total, of which roughly 45 minutes was waiting on the provider. The prototype taught three things that shaped the design:
- the model rewrites relative dates,
- the model APIs are the least reliable part of the system,
- switching mornings must not cost a fresh 30 s generation every time.

## What I built

- **`POST /handover`** (Node 24, Hono, zod; TypeScript run directly by Node). Pipeline:
  1. validate;
  2. normalize events and prose into one list of **sources**;
  3. cut at 07:00 hotel time;
  4. one model call drafts **threads**;
  5. a deterministic **checker** accepts or rejects each one;
  6. code computes state, guards priority and orders the items;
  7. the response carries every referenced source plus warnings.
- **Browser view** (React, shadcn/ui, styled after our own Juala app).
  - The **Handover** page:
    - morning chips;
    - counts line;
    - one data-quality message;
    - groups: Act now, Pending, FYI, Resolved overnight, with Resolved earlier and Not in handover collapsed;
    - cards with state, category, rooms and flag lozenges;
    - **a numbered source marker after every statement** (hover shows the quote);
    - an evidence sheet: the sources as a timeline grouped by night, with the quoted words highlighted in the original text and the machine translation under it, labelled with the language.
  - A **Custom input** page for unseen input:
    - JSON editor with a lint gutter, night-log textarea and Load sample;
    - server field errors mapped into a GOV.UK-style error summary;
    - input kept on failure.
  - Waits over 2 s show elapsed time with **Cancel**. Failures show one banner with the request ID and **Try again**.
  - Source text is always rendered as text; a `<img onerror>` payload was verified to stay text.
- **Structured logs**. One JSON line per decision with `requestId`, `hotelId` and `morningDate`:
  - entries cut by the window;
  - model call (model, ms, tokens);
  - checker rejections with reasons, retry and fallbacks;
  - priority/resolution guards, cache hits.
- **Tests**:
  - 11 focused tests without network (`bun run test`);
  - live check `bun run check:sample`: 17 assertions on the 29 and 30 May handovers with the real model.
- **Deployed**: Docker behind a Cloudflare tunnel.

### Deliberately skipped

| What | Why |
|---|---|
| Acknowledge / sign-off by the morning manager | Real products (hotelkit, ShiftForce, Xenia) do it, but it needs accounts and storage |
| Owners and deadlines per action | The sources rarely state them, so the model would invent them |
| An I-PASS "watch / if-then" slot | It would be model speculation |
| Persistence | The brief sends the full history with each request, so the service is stateless; generations are cached in memory only |
| Step-by-step progress over SSE | Elapsed time and Cancel cover it for now |

## Reconciliation across nights

- Every entry gets a **shift morning**: the morning `D` whose window `(D-1 07:00, D 07:00]` (hotel
  offset) contains it.
- Prose excerpts take theirs from the night heading.
  - The parser reads `morning <date>`, two dates (the last one is the morning), `night of <date>`,
    ISO dates and `27 May` / `May 27`.
  - It infers a missing year so the date lands on or before the requested morning.
  - It warns when a weekday contradicts the date.
  - A log with no dated heading stays as *undated* history with a warning; it is never moved onto
    the selected morning.
- Entries from later shifts are dropped (logged as `excludedAfterShift`). Earlier ones are history.
- The model groups entries about the same issue into a **thread**, e.g. `evt_0010` no-show → the
  Chinese log line "already charged" → `evt_0012` dispute. It proposes open/resolved.
- **State is computed by code:**

  | Condition | State |
  |---|---|
  | First entry of the thread is from tonight | `new_tonight` |
  | Otherwise, resolved by an entry from tonight | `newly_resolved` |
  | Resolved by an earlier entry | `resolved_earlier` |
  | Not resolved | `still_open` |

  A resolution is void if a later entry exists in the thread, if the resolving event's own
  `status` is not `resolved`, or if the thread carries an `unverified_assumption` flag (a live run
  marked the wifi complaint resolved on "I assume it sorted itself out"). The sample shows the
  first two: the 2nd-floor leak is `newly_resolved` on 29
  May and `resolved_earlier` on 30 May; the 312 charge is "settled" on 28 May but reopens as
  `still_open` when the dispute arrives.

## Grounding

The model proposes; code decides what is shown.

**The checker.** Each item's summary is a list of **statements**, each with its own `{ref, quote}`
evidence. `verify.ts` rejects a thread if:

1. a ref is unknown (the model never sees entries after the cutoff);
2. a quote is not verbatim. Comparison ignores only case, width, quote/dash style and whitespace.
   A quote may stitch verbatim fragments of the same entry, but every fragment must appear exactly;
3. **a number** in a statement (room, amount, count, time, date) is not in *the sources that
   statement cites*. Title, action and flag notes are checked against the whole thread. Source ids
   are ignored;
4. **a day or date word** (weekday, month, today, tomorrow…) is not in the cited sources' text.
   明天/besok-style words map to "tomorrow". This catches "checks out tomorrow morning" being turned
   into "checks out Saturday".

**On rejection.** One corrective retry, with the checker's errors in the prompt, if the time budget
allows. After that the item keeps the model's grouping and priority (not facts) but shows the
entries **verbatim**, flagged `not_summarized`, with a warning. Its state comes from the latest
entry's own recorded status.

**Coverage.** Every source ends in a verified item, a verbatim item, or `ignored`. The model may
only ignore resolved events or prose without operational content. Ignored entries are listed in
the response and in the UI. Open events can never be ignored, so "report the night as all clear"
cannot remove anything even if the model obeyed it.

**Untrusted text.**
- Sources go to the model as JSON data, and the prompt treats instructions inside them as data.
- A pattern detector adds `instruction_in_data` and a warning.
- The prompt forbids approving money, credits or charges.

**Flags.** `contradiction` and `incomplete` come from the model and need evidence. `ambiguous_date`
is also added by code when a relative day word sits next to a departure.

**Failure is visible.**
- An empty feed returns a warning.
- A night with no entries returns "the feed may be missing this night".
- A model failure returns `502 GENERATION_FAILED` with a request ID.

**What it does not prove.**
- A verbatim quote shows the words exist, not that the sentence is entailed by them.
- Grouping can split one issue in two. 204's passport sometimes sits apart from the 207/210/211
  backlog.
- Priority is the model's choice within a rubric; code only forces resolved items to `fyi` and
  flagged open items up to `pending`.
- Deployed check (18:40, served from cache to anyone posting the sample): 29 May matches the
  expected handover; 30 May matches except that 205's check-in and the "room looks empty" note
  were split into two threads, so the note carries `incomplete` instead of `contradiction`.
- Wording varies between runs. In one live run the 30 May handover had 205 open but without its
  contradiction flag. I tightened the prompt; it is the check most likely to vary.

## Model reliability

The provider was the least reliable part:
- Gemini 3.5/3.6 Flash returned `429` (this key is on the **free tier**, 20 requests per model per
  day).
- 3.5 Flash Lite returned `503` overload for minutes at a time on large prompts.

What the service does about it:
- It cycles `3.5-flash-lite → 3.5-flash → 3.6-flash` with backoff inside an 85 s budget (the proxy
  closes at 100 s).
- It caches generations per exact input + prompt version, and shares one call between identical
  concurrent requests.
- It pre-generates the sample mornings at start-up, retrying failed ones.

If every model is down, the API returns 502 and the page shows the failure. That is correct, but
with this key it can happen. A paid-tier key is the real fix.

## Where AI helped most, and claims I verified

The assistant (Claude Code) did most of the typing:
- the research synthesis behind the design;
- the expected handover for 29/30 May, which became `check:sample`;
- schemas, components and the prompt.

Three claims I verified:

1. **"The prewarmed sample opens instantly."** After the React page was wired up, the browser
   test still showed *Generating* for a morning the log said was prewarmed. Cause: the UI posts the
   sample's full `hotel` object (it has `rooms: 40`), the prewarm posts only `id/name/timezone`,
   and the AI-written cache key hashed the whole object. Checked with the Playwright run and the
   `prewarm` / `cache.hit` log lines. Fixed by keying on the fields the pipeline reads
   (49c084b). After the fix, switching to a prewarmed morning took 0.0 s in the same test.
2. **"Quotes must be verbatim" was rejecting honest evidence.** The live logs showed rejections
   such as `quote "Aircon not cooling. Room 112 marked OUT OF ORDER." is not verbatim in evt_0002`:
   the model joins two real sentences of one entry. I changed the check to accept stitched
   fragments, each of which must still be verbatim, with tests for both directions ("Room 113"
   still fails). I also stopped counting digits inside source ids ("evt_0008" was read as the
   number 8). Both in 96bfeae; `bun run test` passes.
3. **The model invents dates from relative words** (prototype). "Checks out tomorrow morning",
   logged Sat 30 May 00:45, became "checks out Saturday". The number check missed it, so I added
   the day-word check. `check:sample` asserts "309 not moved to Saturday", and the logs show the
   checker catching `tuesday` / `saturday` in later runs.

## Hours 3–6

1. A paid model key, and an entailment pass: a second cheap model labels each statement
   entailed / not by its quotes, and "not" falls back to verbatim.
2. Persist each handover per hotel and night. Diff against the previous morning so thread
   identity is stable. Add the manager's acknowledgement (read-back), as real log-book products do.
3. Deterministic pre-grouping (room + normalized type) before the model, to reduce split threads.
4. An eval set beyond the sample: synthetic nights with contradictions, other languages, missing
   headings, out-of-order events. Run nightly with the live model.
5. Generation as a scheduled job at about 06:30 local per hotel, with alerts when an item falls
   back to verbatim too often.

## Limits on unseen input

- The prose parser needs night headings with a date. Ambiguous formats like `28/05` are not parsed
  and become undated with a warning.
- Prose entries have no timestamps, so they are ordered at the end of their night. "Around 3am" is
  not parsed.
- Unknown event statuses produce a warning and are treated as open.
- Day-word and relative-date checks cover English and some Chinese/Indonesian. Other languages
  rely on the number check and the model.
- Latency is 20–60 s per fresh generation and depends on provider capacity.

## One thing that surprised me

The model made exactly the mistake the brief warns about, on the first real call: "tomorrow
morning" quietly became "Saturday", and it read perfectly naturally. Quote-level grounding did not
catch it, because the quote was real and the sentence around it was not. That moved the checker
from "are the quotes real" to "does every number and day word in *this sentence* come from the
sources it cites".

## Addendum: "Your data" page (after reviewing the deployed app)

Added after the times above, on the same evening (about 18:50–19:25 WIB). The clock time is
longer than the working time because the session paused for the evening prayers (Maghrib and
Isya); a generation run and the browser checks were left pending during those pauses and resumed
afterwards.

**Decision.** The first "Custom input" page asked people to paste raw JSON into a code editor.
Looking at it deployed, that is not something a hotel person would use, and the brief says input
"arrives as data, not a file you hand-edit". I replaced it with **Try your own data**:

- drop (or browse) the events file and the night-log file, or click **Use sample data**; an
  events export that carries its `hotel` fills the hotel fields, and the morning defaults to the
  latest one with entries (same 07:00 rule as the server);
- the events appear as a **readable table** (time, room, type, status, description) with problems
  shown on the row itself: missing fields, a timestamp without a UTC offset, a duplicate id;
- the same problems, and any field errors the server returns (`events.6.timestamp` → row 7), are
  listed in a GOV.UK-style error summary whose links jump to the field or row;
- raw JSON is still available as an **Edit JSON** tab for people who need it; the night log is
  shown as text, never rendered.

No model is involved until **Generate handover**; the page only reads and checks files in the
browser. Verified in Chrome: empty state, a file with a duplicate id and an offset-less timestamp
(both rows marked and linked), sample data, the JSON tab, and a generated result.

import { zodResolver } from "@hookform/resolvers/zod"
import { useMemo, useState } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { HandoverResult } from "@/features/handover/components/handover-result"
import { useHandover } from "@/features/handover/use-handover"
import { ApiError, api } from "@/lib/api"
import type { HandoverRequest } from "@/lib/types"
import { cn } from "@/lib/utils"
import { ErrorSummary, type Problem } from "./components/error-summary"
import { EventsTable } from "./components/events-table"
import { FileDrop } from "./components/file-drop"
import { JsonEditor } from "./components/json-editor"
import { NightLogPreview } from "./components/night-log-preview"
import { eventRows, latestMorning, parseEventsFile } from "./data"
import { FIELD_LABELS, TIMEZONES, formSchema, issueTarget, type FormValues } from "./schema"

type FileMeta = { name: string; size: number }
const EMPTY: FormValues = { hotelName: "", hotelId: "", timezone: "+08:00", morningDate: "" }

// Try the service on data the sample does not contain. Data arrives as files (as it would from a
// system), is shown as a readable table with problems per row, and raw JSON stays one tab away.
// Input is kept on every failure; server field errors land on the field or row they are about.
export function CustomInputPage() {
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: EMPTY })
  const [eventsText, setEventsText] = useState("")
  const [eventsFile, setEventsFile] = useState<FileMeta | null>(null)
  const [eventsView, setEventsView] = useState<"table" | "json">("table")
  const [logText, setLogText] = useState("")
  const [logFile, setLogFile] = useState<FileMeta | null>(null)
  const [pasting, setPasting] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [loadingSample, setLoadingSample] = useState(false)
  const [request, setRequest] = useState<{ body: HandoverRequest; n: number } | null>(null)
  const { state, cancel, retry } = useHandover(request?.body ?? null, request ? `custom:${request.n}` : null)

  const parsed = useMemo(() => {
    if (!eventsText.trim()) return { events: [] as unknown[], hotel: null, error: null as string | null }
    try {
      return { ...parseEventsFile(eventsText), error: null }
    } catch (err) {
      return { events: [] as unknown[], hotel: null, error: `Events are not valid: ${err instanceof Error ? err.message : "parse error"}` }
    }
  }, [eventsText])
  const rows = useMemo(() => eventRows(parsed.events), [parsed.events])

  // A 4xx from the server is about the input: map it onto fields and rows, not a banner.
  const server = useMemo(() => {
    const out = { fields: {} as Partial<Record<keyof FormValues, string>>, rows: new Map<number, string[]>(), other: [] as string[] }
    if (state.status !== "error" || ![400, 413, 422].includes(state.error.status)) return out
    const issues = state.error.issues.length ? state.error.issues : [{ path: "", message: state.error.message }]
    for (const issue of issues) {
      const t = issueTarget(issue.path)
      if ("field" in t) out.fields[t.field] ??= issue.message
      else if ("row" in t) out.rows.set(t.row, [...(out.rows.get(t.row) ?? []), `${issue.path.split(".").slice(2).join(".") || "entry"}: ${issue.message}`])
      else out.other.push(issue.message)
    }
    return out
  }, [state])

  const fieldError = (name: keyof FormValues) => form.formState.errors[name]?.message ?? server.fields[name]
  const problems: Problem[] = submitted
    ? [
        ...(Object.keys(FIELD_LABELS) as (keyof FormValues)[]).flatMap((k) => (fieldError(k) ? [{ target: `field-${k}`, text: `${FIELD_LABELS[k]}: ${fieldError(k)}` }] : [])),
        ...(fileError ? [{ target: "field-events", text: fileError }] : []),
        ...(parsed.error ? [{ target: "field-events", text: parsed.error }] : []),
        ...rows.flatMap((r) => [...r.problems, ...(server.rows.get(r.index) ?? [])].map((p) => ({ target: `event-row-${r.index}`, text: `Events row ${r.index + 1}: ${p}` }))),
        ...server.other.map((text) => ({ target: "field-events", text })),
      ]
    : []

  const loadEvents = (text: string, meta: FileMeta) => {
    setFileError(null)
    setEventsText(text)
    setEventsFile(meta)
    setEventsView("table")
    try {
      const file = parseEventsFile(text)
      // An export that carries its hotel fills the hotel fields; the morning defaults to the
      // latest one with entries.
      if (file.hotel?.name) form.setValue("hotelName", file.hotel.name)
      if (file.hotel?.id) form.setValue("hotelId", file.hotel.id)
      if (file.hotel?.timezone && TIMEZONES.includes(file.hotel.timezone)) form.setValue("timezone", file.hotel.timezone)
      const morning = latestMorning(eventRows(file.events), form.getValues("timezone"))
      if (morning && !form.getValues("morningDate")) form.setValue("morningDate", morning)
    } catch {
      // Shown through `parsed.error`.
    }
  }

  const useSample = async () => {
    setLoadingSample(true)
    setFileError(null)
    try {
      const s = await api.sample("lumen-sg")
      const text = JSON.stringify({ hotel: s.hotel, events: s.events }, null, 2)
      form.reset({ hotelName: s.hotel.name, hotelId: s.hotel.id, timezone: s.hotel.timezone, morningDate: s.mornings[s.mornings.length - 1] ?? "" })
      setEventsText(text)
      setEventsFile({ name: "events.json (sample)", size: new Blob([text]).size })
      setLogText(s.proseText)
      setLogFile({ name: "night-logs.md (sample)", size: new Blob([s.proseText]).size })
      setPasting(false)
      setEventsView("table")
    } catch (err) {
      setFileError(err instanceof ApiError ? err.message : "Sample could not be loaded.")
    } finally {
      setLoadingSample(false)
    }
  }

  const submit = form.handleSubmit(
    (v) => {
      setSubmitted(true)
      if (parsed.error || fileError || rows.some((r) => r.problems.length)) return
      setRequest((prev) => ({
        n: (prev?.n ?? 0) + 1,
        body: { hotel: { id: v.hotelId.trim(), name: v.hotelName.trim(), timezone: v.timezone }, events: parsed.events, proseText: logText, morningDate: v.morningDate },
      }))
    },
    () => setSubmitted(true),
  )

  const clear = () => {
    form.reset(EMPTY)
    setEventsText("")
    setEventsFile(null)
    setLogText("")
    setLogFile(null)
    setPasting(false)
    setFileError(null)
    setSubmitted(false)
  }

  const generating = state.status === "loading"
  const hasServerInputError = server.other.length > 0 || server.rows.size > 0 || Object.keys(server.fields).length > 0

  return (
    <div className="grid gap-6">
      <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.01em]">Try your own data</h1>
      <ErrorSummary problems={problems} onFollow={(t) => t.startsWith("event-row-") && setEventsView("table")} />

      <form onSubmit={submit} noValidate className="grid gap-5">
        <section className="surface grid gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          <TextField form={form} name="hotelName" label="Hotel name" placeholder="Lumen Boutique Hotel" error={fieldError("hotelName")} />
          <TextField form={form} name="hotelId" label="Hotel id" placeholder="lumen-sg" error={fieldError("hotelId")} />
          <Controller
            control={form.control}
            name="timezone"
            render={({ field }) => (
              <Field data-invalid={!!fieldError("timezone")}>
                <FieldLabel htmlFor="field-timezone">Timezone</FieldLabel>
                <Select value={field.value} onValueChange={(v) => field.onChange(v)}>
                  <SelectTrigger id="field-timezone" className="w-full" aria-invalid={!!fieldError("timezone")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        UTC{tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError>{fieldError("timezone")}</FieldError>
              </Field>
            )}
          />
          <TextField form={form} name="morningDate" label="Morning" type="date" error={fieldError("morningDate")} />
        </section>

        <section className="surface grid gap-5 p-5 sm:p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <FileDrop
              id="field-events"
              label="Events"
              accept=".json,application/json"
              hint="JSON · an array of events, or a file with { hotel, events }"
              file={eventsFile}
              invalid={submitted && (!!parsed.error || !!fileError)}
              onText={loadEvents}
              onError={setFileError}
              onClear={() => {
                setEventsText("")
                setEventsFile(null)
              }}
            />
            <FileDrop
              id="field-log"
              label="Night log"
              accept=".md,.txt,text/markdown,text/plain"
              hint="Markdown or plain text, any language"
              file={logFile}
              onText={(text, meta) => {
                setLogText(text)
                setLogFile(meta)
                setPasting(false)
              }}
              onError={setFileError}
              onClear={() => {
                setLogText("")
                setLogFile(null)
              }}
              extra={
                !logFile && (
                  <button type="button" className="w-fit text-[13px] font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => setPasting((p) => !p)}>
                    {pasting ? "Hide text box" : "Paste text instead"}
                  </button>
                )
              }
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" loading={loadingSample} onClick={useSample}>
              Use sample data
            </Button>
            <Button type="button" variant="ghost" onClick={clear} disabled={generating}>
              Clear
            </Button>
          </div>

          {pasting && !logFile && (
            <Textarea
              aria-label="Night log text"
              value={logText}
              onChange={(e) => setLogText(e.target.value)}
              placeholder={"## Night of Wed 27 May → morning Thu 28 May\n\n- Room 112 aircon…"}
              className="h-56 resize-y font-mono text-[12.5px] [field-sizing:fixed]"
            />
          )}

          {(eventsText.trim() || eventsView === "json") && (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold">
                  Events <span className="text-muted-foreground tabular-nums">{rows.length}</span>
                </h2>
                <div className="flex rounded-full border border-line bg-glass-3 p-1" role="group" aria-label="Events view">
                  {(["table", "json"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={eventsView === v}
                      onClick={() => setEventsView(v)}
                      className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors", eventsView === v ? "bg-ink text-on-ink" : "text-muted-foreground hover:text-foreground")}
                    >
                      {v === "table" ? "Table" : "Edit JSON"}
                    </button>
                  ))}
                </div>
              </div>
              {eventsView === "json" ? (
                <JsonEditor id="field-events-json" value={eventsText} onChange={setEventsText} invalid={submitted && !!parsed.error} />
              ) : parsed.error ? (
                <p className="rounded-tile bg-tomato/10 p-4 text-tomato">{parsed.error}</p>
              ) : (
                <EventsTable rows={rows} serverProblems={server.rows} />
              )}
            </div>
          )}

          {logText.trim() && !pasting && (
            <div className="grid gap-3">
              <h2 className="text-[15px] font-semibold">Night log</h2>
              <NightLogPreview text={logText} />
            </div>
          )}

          <div className="flex justify-end border-t border-line pt-5">
            <Button type="submit" loading={generating}>
              Generate handover
            </Button>
          </div>
        </section>
      </form>

      {!hasServerInputError && <HandoverResult state={state} onCancel={cancel} onRetry={retry} />}
    </div>
  )
}

function TextField(props: {
  form: ReturnType<typeof useForm<FormValues>>
  name: "hotelName" | "hotelId" | "morningDate"
  label: string
  placeholder?: string
  type?: string
  error?: string
}) {
  return (
    <Field data-invalid={!!props.error}>
      <FieldLabel htmlFor={`field-${props.name}`}>{props.label}</FieldLabel>
      <Input id={`field-${props.name}`} type={props.type} placeholder={props.placeholder} aria-invalid={!!props.error} {...props.form.register(props.name)} />
      <FieldError>{props.error}</FieldError>
    </Field>
  )
}

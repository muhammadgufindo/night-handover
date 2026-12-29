import { zodResolver } from "@hookform/resolvers/zod"
import { useMemo, useState } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { HandoverResult } from "@/features/handover/components/handover-result"
import { useHandover } from "@/features/handover/use-handover"
import { ApiError, api } from "@/lib/api"
import type { HandoverRequest } from "@/lib/types"
import { ErrorSummary } from "./components/error-summary"
import { JsonEditor } from "./components/json-editor"
import { formSchema, parseEvents, serverIssueField, TIMEZONES, type FormValues } from "./schema"

const EMPTY: FormValues = { hotelName: "", hotelId: "", timezone: "+08:00", morningDate: "", eventsJson: "", proseText: "" }

// Generate a handover from input the sample does not contain (the brief's "unseen input").
// Input is kept on every failure; server field errors come back into the error summary.
export function CustomInputPage() {
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: EMPTY, mode: "onSubmit" })
  const [request, setRequest] = useState<{ body: HandoverRequest; n: number } | null>(null)
  const [loadingSample, setLoadingSample] = useState(false)
  const [sampleError, setSampleError] = useState<string | null>(null)
  const { state, cancel, retry } = useHandover(request?.body ?? null, request ? `custom:${request.n}` : null)

  // A 4xx from the server is a problem with the input: show it on the form, not as a banner.
  const serverErrors = useMemo(() => {
    if (state.status !== "error" || ![400, 413, 422].includes(state.error.status)) return {}
    const out: Partial<Record<keyof FormValues, string>> = {}
    const issues = state.error.issues.length ? state.error.issues : [{ path: "", message: state.error.message }]
    for (const issue of issues) {
      const { field, message } = serverIssueField(issue.path, issue.message)
      out[field] ??= message
    }
    return out
  }, [state])
  const clientErrors = Object.fromEntries(Object.entries(form.formState.errors).map(([k, v]) => [k, v?.message ?? "Invalid"])) as Partial<Record<keyof FormValues, string>>
  const errors = Object.keys(clientErrors).length ? clientErrors : serverErrors
  const generating = state.status === "loading"

  const submit = form.handleSubmit((v) => {
    setRequest((prev) => ({
      n: (prev?.n ?? 0) + 1,
      body: { hotel: { id: v.hotelId.trim(), name: v.hotelName.trim(), timezone: v.timezone }, events: parseEvents(v.eventsJson), proseText: v.proseText, morningDate: v.morningDate },
    }))
  })

  const loadSample = async () => {
    setLoadingSample(true)
    setSampleError(null)
    try {
      const s = await api.sample("lumen-sg")
      form.reset({
        hotelName: s.hotel.name,
        hotelId: s.hotel.id,
        timezone: s.hotel.timezone,
        morningDate: s.mornings[s.mornings.length - 1] ?? "",
        eventsJson: JSON.stringify(s.events, null, 2),
        proseText: s.proseText,
      })
    } catch (err) {
      setSampleError(err instanceof ApiError ? err.message : "Sample could not be loaded.")
    } finally {
      setLoadingSample(false)
    }
  }

  return (
    <div className="grid gap-6">
      <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.01em]">Custom input</h1>
      <ErrorSummary errors={errors} />
      <form onSubmit={submit} noValidate className="surface grid gap-5 p-5 sm:p-6">
        <FieldGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TextField form={form} name="hotelName" label="Hotel name" placeholder="Lumen Boutique Hotel" error={errors.hotelName} />
          <TextField form={form} name="hotelId" label="Hotel id" placeholder="lumen-sg" error={errors.hotelId} />
          <Controller
            control={form.control}
            name="timezone"
            render={({ field }) => (
              <Field data-invalid={!!errors.timezone}>
                <FieldLabel htmlFor="field-timezone">Timezone</FieldLabel>
                <Select value={field.value} onValueChange={(v) => field.onChange(v)}>
                  <SelectTrigger id="field-timezone" className="w-full" aria-invalid={!!errors.timezone}>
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
                <FieldError>{errors.timezone}</FieldError>
              </Field>
            )}
          />
          <TextField form={form} name="morningDate" label="Morning" type="date" error={errors.morningDate} />
        </FieldGroup>
        <div className="grid gap-4 lg:grid-cols-2">
          <Controller
            control={form.control}
            name="eventsJson"
            render={({ field }) => (
              <Field data-invalid={!!errors.eventsJson}>
                <FieldLabel htmlFor="field-eventsJson">Events (JSON)</FieldLabel>
                <JsonEditor id="field-eventsJson" value={field.value} onChange={field.onChange} invalid={!!errors.eventsJson} />
                <FieldError>{errors.eventsJson}</FieldError>
              </Field>
            )}
          />
          <Field data-invalid={!!errors.proseText}>
            <FieldLabel htmlFor="field-proseText">Night log</FieldLabel>
            <Textarea
              id="field-proseText"
              {...form.register("proseText")}
              placeholder={"## Night of Wed 27 May → morning Thu 28 May\n\n- Room 112 aircon…"}
              className="h-[322px] resize-none font-mono text-[12.5px] [field-sizing:fixed]"
              aria-invalid={!!errors.proseText}
            />
            <FieldError>{errors.proseText}</FieldError>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" loading={loadingSample} onClick={loadSample}>
            Load sample
          </Button>
          <Button type="button" variant="ghost" onClick={() => form.reset(EMPTY)} disabled={generating}>
            Clear
          </Button>
          {sampleError && <span className="text-[13px] text-tomato">{sampleError}</span>}
          <Button type="submit" className="ml-auto" loading={generating}>
            Generate handover
          </Button>
        </div>
      </form>
      {Object.keys(serverErrors).length === 0 && <HandoverResult state={state} onCancel={cancel} onRetry={retry} />}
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

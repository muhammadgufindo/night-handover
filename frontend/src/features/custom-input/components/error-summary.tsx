import { useEffect, useRef } from "react"

import { FIELD_LABELS, type FormValues } from "../schema"

// GOV.UK error summary: one box above the form, focused when it appears, each problem links to
// its field with the same wording as the message next to the field.
export function ErrorSummary(props: { errors: Partial<Record<keyof FormValues, string>> }) {
  const ref = useRef<HTMLDivElement>(null)
  const entries = Object.entries(props.errors) as [keyof FormValues, string][]
  const signature = entries.map(([k, v]) => k + v).join("|")
  useEffect(() => {
    if (signature) ref.current?.focus()
  }, [signature])
  if (!entries.length) return null
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="grid gap-2 rounded-card border-2 border-tomato bg-float p-5 outline-none">
      <h2 className="text-[17px] font-semibold">There is a problem</h2>
      <ul className="grid gap-1">
        {entries.map(([field, message]) => (
          <li key={field}>
            <a href={`#field-${field}`} className="font-semibold text-tomato underline underline-offset-2" onClick={(e) => {
              e.preventDefault()
              const el = document.getElementById(`field-${field}`)
              // The JSON editor's focusable element is its content area.
              ;(el?.querySelector<HTMLElement>(".cm-content") ?? el)?.focus()
            }}>
              {FIELD_LABELS[field]}: {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

import { useEffect, useRef } from "react"

export type Problem = { target: string; text: string }

// GOV.UK error summary: one box above the form, focused when it appears; each problem links to
// the field or table row it is about.
export function ErrorSummary(props: { problems: Problem[]; onFollow?: (target: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const signature = props.problems.map((p) => p.target + p.text).join("|")
  useEffect(() => {
    if (signature) ref.current?.focus()
  }, [signature])
  if (!props.problems.length) return null
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="grid gap-2 rounded-card border-2 border-tomato bg-float p-5 outline-none">
      <h2 className="text-[17px] font-semibold">There is a problem</h2>
      <ul className="grid gap-1">
        {props.problems.slice(0, 8).map((p, i) => (
          <li key={i}>
            <a
              href={`#${p.target}`}
              className="font-semibold text-tomato underline underline-offset-2"
              onClick={(e) => {
                e.preventDefault()
                props.onFollow?.(p.target)
                window.setTimeout(() => {
                  const el = document.getElementById(p.target)
                  el?.scrollIntoView({ block: "center", behavior: "smooth" })
                  ;(el?.querySelector<HTMLElement>("input, .cm-content, textarea") ?? el)?.focus({ preventScroll: true })
                }, 50)
              }}
            >
              {p.text}
            </a>
          </li>
        ))}
        {props.problems.length > 8 && <li className="text-[13px] text-muted-foreground">and {props.problems.length - 8} more</li>}
      </ul>
    </div>
  )
}

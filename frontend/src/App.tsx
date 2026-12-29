import { Moon } from "lucide-react"
import { Suspense, lazy, useEffect, useState } from "react"

import { HandoverPage } from "@/features/handover/handover-page"
import { cn } from "@/lib/utils"

// The form (with its JSON editor) is loaded only when first opened.
const CustomInputPage = lazy(() => import("@/features/custom-input/custom-input-page").then((m) => ({ default: m.CustomInputPage })))

type View = "handover" | "custom"
const viewFromHash = (): View => (window.location.hash === "#/custom" ? "custom" : "handover")

export default function App() {
  const [view, setView] = useState<View>(viewFromHash)
  const [customOpened, setCustomOpened] = useState(view === "custom")
  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash())
      if (viewFromHash() === "custom") setCustomOpened(true)
    }
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-6 sm:px-6 sm:py-8">
      <div className="mesh" aria-hidden="true" />
      <nav className="flex items-center justify-between gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-ink text-butter" aria-hidden="true">
          <Moon className="size-5" />
        </span>
        <div className="flex rounded-full border border-rim bg-glass-2 p-1 shadow-soft">
          {([
            ["handover", "#/", "Handover"],
            ["custom", "#/custom", "Custom input"],
          ] as const).map(([key, href, label]) => (
            <a
              key={key}
              href={href}
              aria-current={view === key ? "page" : undefined}
              className={cn("rounded-full px-4 py-2 text-[13px] font-semibold transition-colors", view === key ? "bg-ink text-on-ink" : "text-muted-foreground hover:text-foreground")}
            >
              {label}
            </a>
          ))}
        </div>
      </nav>
      {/* Both stay mounted so a generation in progress and the form survive switching pages. */}
      <div hidden={view !== "handover"}>
        <HandoverPage />
      </div>
      {customOpened && (
        <div hidden={view !== "custom"}>
          <Suspense fallback={null}>
            <CustomInputPage />
          </Suspense>
        </div>
      )}
    </div>
  )
}

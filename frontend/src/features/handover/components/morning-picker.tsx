import { CalendarDays } from "lucide-react"

import { dayLabel } from "@/lib/format"
import { cn } from "@/lib/utils"

const chip = "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors"
const off = "border-line-2 bg-glass-2 hover:bg-glass-3"
const on = "border-ink bg-ink text-on-ink"

// Mornings that have entries as chips (Opera log book: pick a log date), plus any other date.
export function MorningPicker(props: { mornings: string[]; value: string | null; onChange: (date: string) => void }) {
  const other = !!props.value && !props.mornings.includes(props.value)
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Handover morning">
      {props.mornings.map((date) => (
        <button key={date} type="button" aria-pressed={props.value === date} onClick={() => props.onChange(date)} className={cn(chip, props.value === date ? on : off)}>
          {dayLabel(date)}
        </button>
      ))}
      <label className={cn(chip, "cursor-pointer", other ? on : off)}>
        <CalendarDays className="size-4" />
        <span className="sr-only">Another morning</span>
        <input
          type="date"
          value={props.value ?? ""}
          onChange={(e) => e.target.value && props.onChange(e.target.value)}
          className="bg-transparent text-[13px] outline-none [&::-webkit-calendar-picker-indicator]:hidden"
        />
      </label>
    </div>
  )
}

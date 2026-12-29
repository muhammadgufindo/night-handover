import { z } from "zod"

// Client-side checks for quick feedback; the server's validation stays the source of truth and
// its field errors are mapped back onto these fields (see serverIssueField).
export const formSchema = z.object({
  hotelName: z.string().trim().min(1, "Enter the hotel name"),
  hotelId: z.string().trim().min(1, "Enter a hotel id, e.g. lumen-sg"),
  timezone: z.string().regex(/^[+-]\d{2}:\d{2}$/, "Choose the hotel's UTC offset"),
  morningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the handover morning"),
  eventsJson: z.string().superRefine((value, ctx) => {
    if (!value.trim()) return
    try {
      const parsed: unknown = JSON.parse(value)
      if (!Array.isArray(parsed) && !Array.isArray((parsed as { events?: unknown })?.events)) {
        ctx.addIssue({ code: "custom", message: "Events must be a JSON array, or an object with an \"events\" array" })
      }
    } catch (err) {
      ctx.addIssue({ code: "custom", message: `Events are not valid JSON: ${err instanceof Error ? err.message : "parse error"}` })
    }
  }),
  proseText: z.string(),
})

export type FormValues = z.infer<typeof formSchema>
export const FIELD_LABELS: Record<keyof FormValues, string> = {
  hotelName: "Hotel name",
  hotelId: "Hotel id",
  timezone: "Timezone",
  morningDate: "Morning",
  eventsJson: "Events",
  proseText: "Night log",
}

// Accepts a bare array or a whole events.json file ({ hotel, events }).
export function parseEvents(value: string): unknown[] {
  if (!value.trim()) return []
  const parsed: unknown = JSON.parse(value)
  return Array.isArray(parsed) ? parsed : ((parsed as { events: unknown[] }).events ?? [])
}

// "events.3.timestamp" → eventsJson with "Event 4, timestamp: …".
export function serverIssueField(path: string, message: string): { field: keyof FormValues; message: string } {
  const [head, index, ...rest] = path.split(".")
  if (head === "hotel") return { field: index === "timezone" ? "timezone" : index === "id" ? "hotelId" : "hotelName", message }
  if (head === "events") return { field: "eventsJson", message: index !== undefined ? `Event ${Number(index) + 1}${rest.length ? `, ${rest.join(".")}` : ""}: ${message}` : message }
  if (head === "morningDate") return { field: "morningDate", message }
  if (head === "proseText") return { field: "proseText", message }
  return { field: "eventsJson", message: path ? `${path}: ${message}` : message }
}

export const TIMEZONES = [
  "-12:00", "-11:00", "-10:00", "-09:00", "-08:00", "-07:00", "-06:00", "-05:00", "-04:00", "-03:30", "-03:00", "-02:00", "-01:00",
  "+00:00", "+01:00", "+02:00", "+03:00", "+03:30", "+04:00", "+04:30", "+05:00", "+05:30", "+05:45", "+06:00", "+06:30",
  "+07:00", "+08:00", "+09:00", "+09:30", "+10:00", "+10:30", "+11:00", "+12:00", "+13:00", "+14:00",
]

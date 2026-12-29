import { z } from "zod"

export const formSchema = z.object({
  hotelName: z.string().trim().min(1, "Enter the hotel name"),
  hotelId: z.string().trim().min(1, "Enter a hotel id, e.g. lumen-sg"),
  timezone: z.string().regex(/^[+-]\d{2}:\d{2}$/, "Choose the hotel's UTC offset"),
  morningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the handover morning"),
})

export type FormValues = z.infer<typeof formSchema>
export const FIELD_LABELS: Record<keyof FormValues, string> = { hotelName: "Hotel name", hotelId: "Hotel id", timezone: "Timezone", morningDate: "Morning" }

// Where a server validation issue belongs: a form field, an events row, or the files.
export type IssueTarget = { field: keyof FormValues } | { row: number } | { events: true } | { log: true }
export function issueTarget(path: string): IssueTarget {
  const [head, second] = path.split(".")
  if (head === "hotel") return { field: second === "timezone" ? "timezone" : second === "id" ? "hotelId" : "hotelName" }
  if (head === "morningDate") return { field: "morningDate" }
  if (head === "events" && second !== undefined && /^\d+$/.test(second)) return { row: Number(second) }
  if (head === "proseText") return { log: true }
  return { events: true }
}

export const TIMEZONES = [
  "-12:00", "-11:00", "-10:00", "-09:00", "-08:00", "-07:00", "-06:00", "-05:00", "-04:00", "-03:30", "-03:00", "-02:00", "-01:00",
  "+00:00", "+01:00", "+02:00", "+03:00", "+03:30", "+04:00", "+04:30", "+05:00", "+05:30", "+05:45", "+06:00", "+06:30",
  "+07:00", "+08:00", "+09:00", "+09:30", "+10:00", "+10:30", "+11:00", "+12:00", "+13:00", "+14:00",
]

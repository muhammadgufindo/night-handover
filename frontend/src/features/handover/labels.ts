import { BadgeCheck, CircleDot, CreditCard, DoorOpen, ShieldAlert, UserRound, Wrench, type LucideIcon } from "lucide-react"

import type { Category, FlagKind, Priority, State } from "@/lib/types"

type Tone = "default" | "ink" | "pine" | "butter" | "tomato" | "soft"

export const PRIORITY: Record<Priority, { label: string; tone: Tone; bar: string }> = {
  act: { label: "Act now", tone: "tomato", bar: "bg-tomato" },
  pending: { label: "Pending", tone: "butter", bar: "bg-butter" },
  fyi: { label: "FYI", tone: "default", bar: "bg-line-2" },
}

export const STATE: Record<State, { label: string; tone: Tone }> = {
  new_tonight: { label: "New tonight", tone: "ink" },
  still_open: { label: "Still open", tone: "default" },
  newly_resolved: { label: "Resolved overnight", tone: "pine" },
  resolved_earlier: { label: "Resolved earlier", tone: "soft" },
}

// Front-office handover categories (Opera departments, ShiftForce/ALICE log categories).
export const CATEGORY: Record<Category, { label: string; icon: LucideIcon }> = {
  arrival_departure: { label: "Arrival / departure", icon: DoorOpen },
  payment: { label: "Payment", icon: CreditCard },
  room_maintenance: { label: "Room & maintenance", icon: Wrench },
  compliance: { label: "Compliance", icon: BadgeCheck },
  guest_issue: { label: "Guest", icon: UserRound },
  safety_security: { label: "Safety & security", icon: ShieldAlert },
  other: { label: "Other", icon: CircleDot },
}

export const FLAG: Record<FlagKind, { label: string; tone: Tone }> = {
  contradiction: { label: "Contradiction", tone: "tomato" },
  instruction_in_data: { label: "Instruction in data", tone: "tomato" },
  incomplete: { label: "Incomplete", tone: "butter" },
  ambiguous_date: { label: "Unclear date", tone: "butter" },
  unverified_assumption: { label: "Unverified", tone: "butter" },
  not_summarized: { label: "Shown as logged", tone: "butter" },
}

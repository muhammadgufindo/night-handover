import type { FieldIssue, Handover, HandoverRequest, Sample } from "./types"

export class ApiError extends Error {
  status: number
  requestId: string | null
  issues: FieldIssue[]
  constructor(message: string, status: number, requestId: string | null, issues: FieldIssue[] = []) {
    super(message)
    this.status = status
    this.requestId = requestId
    this.issues = issues
  }
}

type ErrorBody = { error?: { message?: string; details?: unknown }; requestId?: string }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init.headers } })
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err
    throw new ApiError("The server could not be reached. Check your connection and try again.", 0, null)
  }
  const body = (await res.json().catch(() => null)) as (T & ErrorBody) | null
  if (!res.ok || !body) {
    const issues = Array.isArray(body?.error?.details) ? (body.error.details as FieldIssue[]) : []
    throw new ApiError(body?.error?.message ?? `Request failed (HTTP ${res.status}).`, res.status, body?.requestId ?? res.headers.get("x-request-id"), issues)
  }
  return body
}

export const api = {
  sample: (hotel: string, signal?: AbortSignal) => request<Sample>(`/samples/${encodeURIComponent(hotel)}`, { signal }),
  handover: (input: HandoverRequest, signal?: AbortSignal) => request<Handover>("/handover", { method: "POST", body: JSON.stringify(input), signal }),
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError"
}

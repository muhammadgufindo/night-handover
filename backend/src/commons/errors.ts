// Errors the HTTP layer turns into a response. Anything else is a 500 without details.
export class InputError extends Error {
  details: unknown
  constructor(message: string, details?: unknown) {
    super(message)
    this.details = details
  }
}

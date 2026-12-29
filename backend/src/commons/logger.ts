// One JSON object per line on stdout. Every line of a request carries requestId, hotelId and
// morningDate, so `grep <requestId>` (or a log query on hotelId + morningDate) replays why a
// handover looks the way it does.
export type Fields = Record<string, unknown>
export type Logger = {
  info: (msg: string, fields?: Fields) => void
  warn: (msg: string, fields?: Fields) => void
  error: (msg: string, fields?: Fields) => void
  child: (fields: Fields) => Logger
}

export function createLogger(base: Fields = {}, write: (line: string) => void = (line) => process.stdout.write(line + "\n")): Logger {
  const emit = (level: string) => (msg: string, fields: Fields = {}) => write(JSON.stringify({ time: new Date().toISOString(), level, msg, ...base, ...fields }))
  return {
    info: emit("info"),
    warn: emit("warn"),
    error: emit("error"),
    child: (fields) => createLogger({ ...base, ...fields }, write),
  }
}

export const silentLogger: Logger = createLogger({}, () => {})

// What a hosted failure report may contain and how often one may leave.
// The browser and Node server share these rules so neither can widen them alone.
import type { ErrorEvent } from '@sentry/core'
import { record } from '../validation.ts'

export type ReportConfig = { browser: string; convex: string; release: string; environment: string }

export function reportConfig(value: unknown): ReportConfig | undefined {
  if (!record(value)) return
  const { browser, convex, release, environment } = value
  if (
    typeof browser === 'string' &&
    typeof convex === 'string' &&
    typeof release === 'string' &&
    typeof environment === 'string'
  )
    return { browser, convex, release, environment }
}

// Messages can quote arguments, saves or account details. Keep only codes with a fixed shape.
const shapes = {
  code: /^[A-Z][A-Z0-9_]{2,60}$/,
  status: /^[1-5]\d\d$/,
  // Find the full error under this ID in the Convex dashboard.
  request: /^[0-9a-f]{8,32}$/,
}

export function describe(operation: string, error: unknown) {
  const tags: Record<string, string> = { operation }
  if (!record(error)) return tags
  const cause = record(error.cause) ? error.cause : {}
  const found = {
    code: error.code ?? cause.code,
    status: error.status,
    request: /\[Request ID: (\w+)\]/.exec(String(error.message))?.[1],
  }
  for (const key of ['code', 'status', 'request'] as const) {
    const value = String(found[key])
    if (shapes[key].test(value)) tags[key] = value
  }
  return tags
}

// Build the outgoing event from scratch. Anything a future SDK adds stays behind by default.
export function sanitize(event: ErrorEvent, locate: (file: string) => string | undefined): ErrorEvent {
  const { event_id, timestamp, platform, level, release, environment, sdk, tags = {} } = event
  const { operation, code, status, request } = tags
  return {
    type: undefined,
    event_id,
    timestamp,
    platform,
    level,
    release,
    environment,
    // Without this setting Sentry records the sender's IP address.
    sdk: { name: sdk?.name, version: sdk?.version, settings: { infer_ip: 'never' } },
    // An empty location stops Sentry from looking one up from the connection.
    user: { geo: {} },
    tags: { operation, code, status, request },
    exception: {
      values: event.exception?.values?.map(({ type, stacktrace }) => ({
        type: type && /^[\w.]{1,60}$/.test(type) ? type : 'Error',
        value: String(operation),
        stacktrace: stacktrace && {
          frames: stacktrace.frames?.map(({ filename = '', function: name, lineno, colno }) => {
            const file = locate(filename)
            return {
              filename: file ?? '<external>',
              function: name,
              lineno,
              colno,
              in_app: !!file && !/^node:|node_modules/.test(file),
            }
          }),
        },
      })),
    },
  }
}

// Allow each distinct failure once a day, up to a total. A reconnect loop or an error
// in every frame costs one report. Failed deliveries count too, so an outage cannot retry.
export function dailyLimit(
  max: number,
  load: () => string | null = () => null,
  store: (text: string) => void = () => {},
) {
  let day = 0
  let seen: string[] = []
  return (operation: string, error: unknown, now = Date.now()) => {
    const today = Math.floor(now / 86400000)
    if (day !== today) [day, seen] = [today, []]
    // Tabs share an allowance, and reloading must not reset it.
    try {
      const saved: unknown = JSON.parse(load() ?? 'null')
      if (record(saved) && saved.day === today && Array.isArray(saved.seen))
        seen = [...new Set([...seen, ...saved.seen.map(String)])]
    } catch {}
    const stack = error instanceof Error ? (error.stack ?? '') : ''
    const frame = stack.split('\n').find((line) => /^\s*at |@/.test(line)) ?? ''
    const key = [operation, error instanceof Error ? error.name : typeof error, frame.trim()].join('|')
    if (seen.length >= max || seen.includes(key)) return false
    seen.push(key)
    try {
      store(JSON.stringify({ day, seen }))
    } catch {}
    return true
  }
}

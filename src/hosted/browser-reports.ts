import type { sentry } from './sentry.ts'
import { dailyLimit, describe, reportConfig, sanitize, type ReportConfig } from './report.ts'

const key = 'apogee-reports'
const allow = dailyLimit(
  5,
  () => localStorage.getItem(key),
  (text) => localStorage.setItem(key, text),
)
let config: ReportConfig | undefined
let client: Promise<ReturnType<typeof sentry>> | undefined

// Only the hosted server hands out a configuration, and only to a signed-in page.
export function startReports(value: unknown) {
  config = reportConfig(value)
  client = undefined
}

export function report(project: 'browser' | 'convex', operation: string, error: unknown) {
  if (!config || !allow(project + ':' + operation, error)) return
  const settings = config
  client ??= import('./sentry.ts').then((module) => module.sentry(settings, sanitize))
  // Reporting is best effort. Losing it must never reach the pilot or the error handlers below.
  client.then((capture) => capture(project, error, describe(operation, error))).catch(() => {})
}

let watching = false
export function watchErrors() {
  if (watching) return
  watching = true
  function uncaught(operation: string, error: unknown) {
    // Browser extensions throw here too. Require a frame from Apogee.
    if (error instanceof Error && error.stack?.includes(location.origin)) report('browser', operation, error)
  }
  window.addEventListener('error', (event) => uncaught('window.error', event.error))
  window.addEventListener('unhandledrejection', (event) => uncaught('window.rejection', event.reason))
  // Browsers reclaim contexts from background tabs. Closing a mission removes its canvas first.
  window.addEventListener(
    'webglcontextlost',
    () => {
      if (document.hidden) return
      const error = new Error()
      error.name = 'WebGLContextLost'
      report('browser', 'webgl.context', error)
    },
    true,
  )
}

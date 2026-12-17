import { relative, resolve } from 'node:path'
import { createStackParser, createTransport, Scope, SDK_VERSION } from '@sentry/core'
import { nodeStackLineParser, ServerRuntimeClient } from '@sentry/core/server'
import { dailyLimit, describe, sanitize, type ReportConfig } from '../src/hosted/report.ts'
import { record } from '../src/validation.ts'
import { ConvexFailure } from './convex.ts'

const root = resolve(import.meta.dirname, '..')

function locate(file: string) {
  if (file.startsWith('node:')) return file
  const path = relative(root, file)
  // Absolute paths can name the account that runs the server.
  return file && !path.startsWith('..') ? path : undefined
}

export function serverReports(env: Record<string, string | undefined>) {
  const { SENTRY_BROWSER_DSN, SENTRY_SERVER_DSN, SENTRY_CONVEX_DSN } = env
  if (!SENTRY_BROWSER_DSN && !SENTRY_SERVER_DSN && !SENTRY_CONVEX_DSN) return
  const { APOGEE_RELEASE: release, APOGEE_ENVIRONMENT: environment } = env
  if (!SENTRY_BROWSER_DSN || !SENTRY_SERVER_DSN || !SENTRY_CONVEX_DSN || !release || !environment)
    throw new Error('Set all three Sentry DSNs, APOGEE_RELEASE and APOGEE_ENVIRONMENT, or none of them')
  for (const dsn of [SENTRY_BROWSER_DSN, SENTRY_SERVER_DSN, SENTRY_CONVEX_DSN]) {
    const url = URL.parse(dsn)
    if (!url?.username || url.password || !/^\/\d+$/.test(url.pathname)) throw new Error('Invalid Sentry DSN')
  }

  function open(dsn: string) {
    // Construct the client directly. Sentry.init would instrument requests and collect their data.
    const client = new ServerRuntimeClient({
      dsn,
      release,
      environment,
      platform: 'node',
      _metadata: { sdk: { name: 'sentry.javascript.node', version: SDK_VERSION } },
      integrations: [],
      sendClientReports: false,
      dataCollection: { userInfo: false },
      stackParser: createStackParser(nodeStackLineParser()),
      transport: (options) =>
        createTransport(options, async ({ body }) => {
          const response = await fetch(options.url, {
            method: 'POST',
            headers: options.headers,
            body: typeof body === 'string' ? body : new Uint8Array(body),
            signal: AbortSignal.timeout(5000),
          })
          // Release the connection without reading the reply.
          await response.body?.cancel()
          return {
            statusCode: response.status,
            headers: {
              'x-sentry-rate-limits': response.headers.get('x-sentry-rate-limits'),
              'retry-after': response.headers.get('retry-after'),
            },
          }
        }),
      beforeSend: (event) => sanitize(event, locate),
    })
    client.init()
    return client
  }
  const clients = { server: open(SENTRY_SERVER_DSN), convex: open(SENTRY_CONVEX_DSN) }
  const allow = dailyLimit(50)
  const page: ReportConfig = { browser: SENTRY_BROWSER_DSN, convex: SENTRY_CONVEX_DSN, release, environment }
  return {
    page,
    report(operation: string, error: unknown) {
      // An expired or reused sign-in is the pilot's cue to sign in again.
      if (record(error) && error.error === 'invalid_grant') return
      const failed = error instanceof ConvexFailure
      const source = failed ? error.cause : error
      const name = failed ? error.operation : operation
      if (!allow((failed ? 'convex:' : 'server:') + name, source)) return
      const scope = new Scope().setTags(describe(name, source))
      clients[failed ? 'convex' : 'server'].captureException(source, {}, scope)
    },
    async flush() {
      await Promise.all([clients.server.flush(2000), clients.convex.flush(2000)])
    },
  }
}

export type ServerReports = NonNullable<ReturnType<typeof serverReports>>

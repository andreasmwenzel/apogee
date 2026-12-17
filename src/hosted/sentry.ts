// Loaded after the first failure in hosted play. Standalone play never requests this file.
// Take shared code as arguments. Importing it would split the game's entry, which the
// standalone build inlines as one script.
import { BrowserClient, defaultStackParser, makeFetchTransport, Scope } from '@sentry/browser'
import type { sanitize as Sanitize, ReportConfig } from './report.ts'

export function sentry({ browser, convex, release, environment }: ReportConfig, sanitize: typeof Sanitize) {
  function open(dsn: string) {
    // Construct the client directly. Sentry.init would add breadcrumbs, sessions and global handlers.
    const client = new BrowserClient({
      dsn,
      release,
      environment,
      integrations: [],
      sendClientReports: false,
      dataCollection: { userInfo: false },
      stackParser: defaultStackParser,
      transport: makeFetchTransport,
      transportOptions: { fetchOptions: { referrerPolicy: 'no-referrer', credentials: 'omit' } },
      beforeSend: (event) =>
        sanitize(event, (file) => {
          const url = URL.parse(file)
          return url?.origin === location.origin ? url.pathname : undefined
        }),
    })
    client.init()
    return client
  }
  const clients = { browser: open(browser), convex: open(convex) }
  return (project: keyof typeof clients, error: unknown, tags: Record<string, string>) => {
    clients[project].captureException(error, {}, new Scope().setTags(tags))
    return clients[project].flush(1000)
  }
}

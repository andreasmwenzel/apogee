import { once } from 'node:events'
import { createServer } from 'node:http'
import { text } from 'node:stream/consumers'
import { list, record } from '../src/validation.ts'
import { localServerURL } from './browser-helpers.ts'

export type SinkMode = 'accept' | 'quota' | 'hang' | 'refuse'
export const projects = { browser: '1', server: '2', convex: '3' }
type Project = keyof typeof projects

// Stand in for Sentry's ingest API. Nothing here leaves the machine.
export async function reportSink(mode: SinkMode = 'accept') {
  const received: { project: Project; raw: string; headers: string; event: Record<string, unknown> }[] = []
  const state = { mode }
  const server = createServer((req, res) => {
    void (async () => {
      const raw = await text(req)
      const id = new URL(req.url ?? '/', 'http://sink').pathname.split('/')[2]
      const project = (['browser', 'server', 'convex'] as const).find((name) => projects[name] === id)
      if (!project) throw Error('Unexpected report to ' + req.url)
      for (const line of raw.split('\n')) {
        const event: unknown = line ? JSON.parse(line) : null
        if (record(event) && 'exception' in event)
          received.push({ project, raw, headers: JSON.stringify(req.headers), event })
      }
      if (state.mode === 'hang') return
      if (state.mode === 'refuse') return req.socket.destroy()
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Expose-Headers', 'X-Sentry-Rate-Limits, Retry-After')
      if (state.mode === 'quota')
        res.writeHead(429, { 'Retry-After': '60', 'X-Sentry-Rate-Limits': '60:error:organization' }).end()
      else res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
    })()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const dsn = (project: Project) =>
    localServerURL(server).replace('://', '://' + 'a'.repeat(32) + '@') + '/' + projects[project]
  return {
    received,
    state,
    env: {
      SENTRY_BROWSER_DSN: dsn('browser'),
      SENTRY_SERVER_DSN: dsn('server'),
      SENTRY_CONVEX_DSN: dsn('convex'),
      APOGEE_RELEASE: 'test-release',
      APOGEE_ENVIRONMENT: 'test',
    },
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

// The parts of a report that identify a failure, for readable assertions.
export function summarize({ project, event }: { project: string; event: Record<string, unknown> }) {
  const tags = record(event.tags) ? event.tags : {}
  const values = record(event.exception) && list(event.exception.values) ? event.exception.values : []
  const error = record(values[0]) ? values[0] : {}
  const trace = record(error.stacktrace) && list(error.stacktrace.frames) ? error.stacktrace.frames : []
  return {
    project,
    operation: tags.operation,
    type: error.type,
    tags,
    files: trace.flatMap((frame) => (record(frame) ? [String(frame.filename)] : [])),
  }
}

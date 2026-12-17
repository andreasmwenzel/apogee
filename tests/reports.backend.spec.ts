import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { expect, onTestFinished, test, vi } from 'vitest'
import { WebSocket } from 'ws'
import { accounts } from '../server/identity.ts'
import { serverReports } from '../server/reports.ts'
import { createSession } from '../src/flight/session.ts'
import { dailyLimit, reportConfig } from '../src/hosted/report.ts'
import { required } from '../src/required.ts'
import { record } from '../src/validation.ts'
import { design } from '../src/vehicle/parts.ts'
import { accountFixture } from './account-fixture.ts'
import { localServerURL } from './browser-helpers.ts'
import { reportSink, summarize, type SinkMode } from './report-sink.ts'

async function sinkReports(mode?: SinkMode) {
  const sink = await reportSink(mode)
  onTestFinished(sink.close)
  return { sink, reports: required(serverReports(sink.env)) }
}

test('reporting stays off without a complete, valid configuration', async () => {
  const { sink } = await sinkReports()
  expect(serverReports({})).toBeUndefined()
  expect(serverReports({ APOGEE_RELEASE: 'v1', APOGEE_ENVIRONMENT: 'test' })).toBeUndefined()
  for (const key of Object.keys(sink.env)) {
    expect(() => serverReports({ ...sink.env, [key]: '' })).toThrow('or none of them')
  }
  expect(() => serverReports({ ...sink.env, SENTRY_SERVER_DSN: 'https://sentry.io/1' })).toThrow('Invalid')
  for (const value of [undefined, null, [], { browser: 'x' }]) expect(reportConfig(value)).toBeUndefined()
})

test('a report names the failure and leaves out everything private', async () => {
  const { sink, reports } = await sinkReports()
  const error = Object.assign(new TypeError('pilot@example.com opened save-secret'), {
    code: 'ECONNREFUSED',
    status: 503,
    token: 'token-secret',
    cause: new Error('cause-secret'),
  })
  reports.report('GET /callback', error)
  reports.report('odd', Object.assign(new Error(), { name: 'name secret', code: 'code secret', status: 'x' }))
  reports.report('text', 'thrown-secret')
  await reports.flush()
  const [first, second, third] = sink.received.map(summarize)
  expect(first).toMatchObject({
    project: 'server',
    operation: 'GET /callback',
    type: 'TypeError',
    tags: { code: 'ECONNREFUSED', status: '503' },
  })
  expect(first.files.at(-1)).toBe('tests/reports.backend.spec.ts')
  expect(second).toMatchObject({ type: 'Error', tags: { operation: 'odd' } })
  expect(third.operation).toBe('text')
  for (const { raw, headers, event } of sink.received) {
    expect(raw + headers).not.toMatch(/secret|example\.com/)
    expect(raw).not.toContain(process.cwd())
    expect(event).toMatchObject({
      user: { geo: {} },
      sdk: { name: 'sentry.javascript.node', settings: { infer_ip: 'never' } },
    })
    expect(event.user).toEqual({ geo: {} })
    expect(event).toMatchObject({ release: 'test-release', environment: 'test' })
    for (const key of ['request', 'extra', 'breadcrumbs', 'contexts', 'server_name', 'modules'])
      expect(event).not.toHaveProperty(key)
  }
})

test('an expired sign-in is not a failure', async () => {
  const { sink, reports } = await sinkReports()
  reports.report('GET /callback', Object.assign(new Error(), { status: 400, error: 'invalid_grant' }))
  await reports.flush()
  expect(sink.received).toEqual([])
})

test('repeated errors use one report a day and all errors share a daily cap', () => {
  let saved: string | null = null
  const limit = () =>
    dailyLimit(
      3,
      () => saved,
      (text) => (saved = text),
    )
  const allow = limit()
  const failure = new Error()
  const sent = Array.from({ length: 10000 }, (_, i) => allow('frame', failure, i * 16))
  expect(sent.filter(Boolean)).toHaveLength(1)
  expect(limit()('frame', failure, 1)).toBe(false)
  expect(allow('second', failure, 1)).toBe(true)
  expect(limit()('third', failure, 1)).toBe(true)
  expect(allow('fourth', failure, 1)).toBe(false)
  expect(allow('frame', failure, 86400000)).toBe(true)
  const blocked = () => {
    throw new Error('Storage unavailable')
  }
  const memory = dailyLimit(2, blocked, blocked)
  expect([memory('a', failure, 1), memory('a', failure, 1), memory('b', failure, 1)]).toEqual([
    true,
    false,
    true,
  ])
  const corrupt = dailyLimit(2, () => 'not json')
  expect(corrupt('a', failure, 1)).toBe(true)
})

test('each hosted failure goes once to the project that owns it', async () => {
  const { sink, reports } = await sinkReports()
  const convex = createServer((_, res) => {
    res
      .writeHead(560, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ status: 'error', errorMessage: '[Request ID: 0123abcd] Server Error secret' }))
  }).listen(0, '127.0.0.1')
  await once(convex, 'listening')
  const backend = accounts('http://localhost', 'client_test', localServerURL(convex))
  const { server, origin } = await accountFixture(
    localServerURL(convex),
    {
      revoke: (identity) => backend.revoke(identity),
      finish: async (code) => {
        if (code === 'broken') throw new RangeError('WorkOS secret')
        return {
          subject: 'owner',
          sessionId: 'session-secret',
          expires: Date.now() + 600000,
          token: 'token-secret',
          refreshToken: 'refresh-secret',
        }
      },
      refresh: async () => {
        throw new SyntaxError('refresh secret')
      },
    },
    reports,
  )
  onTestFinished(() => {
    for (const listener of [server, convex]) {
      listener.closeAllConnections()
      listener.close()
    }
  })
  const request = (path: string, cookie = '', headers = {}) =>
    fetch(origin + path, {
      method: path.startsWith('/system') || path === '/token' ? 'POST' : 'GET',
      redirect: 'manual',
      headers: { cookie, origin, ...headers },
    })
  const login = await request('/login')
  const pending = required(login.headers.get('set-cookie')).split(';')[0]
  expect((await request('/callback?state=state&code=broken', pending)).status).toBe(503)
  const callback = await request('/callback?state=state&code=owner', pending)
  const cookie = required(callback.headers.getSetCookie().find((value) => value.startsWith('apogee='))).split(
    ';',
  )[0]
  expect(await (await request('/session')).text()).toBe('null')
  const session: unknown = await (await request('/session', cookie)).json()
  if (!record(session) || typeof session.view !== 'string') throw Error('Expected a session')
  const { view } = session
  expect(session.reports).toEqual(reports.page)
  expect(JSON.stringify(session)).not.toContain(sink.env.SENTRY_SERVER_DSN)
  for (let i = 0; i < 3; i++) {
    const opened = await request('/system/open?id=system-secret', cookie, { 'X-Apogee-View': view })
    expect(opened.status).toBe(503)
  }
  const messages = [
    'x'.repeat(600),
    '{"secret',
    '["secret"]',
    '{"type":"score","course":0,"points":"secret"}',
    Buffer.from('secret'),
  ]
  for (const message of [...messages, ...messages]) {
    const socket = new WebSocket(origin.replace('http', 'ws') + '/fleet?room=secret&scale=1', {
      origin,
      headers: { cookie },
    })
    await once(socket, 'open')
    const closed = once(socket, 'close')
    socket.send(message)
    await closed
  }
  expect(
    (await request('/token', cookie, { 'X-Apogee-View': view, 'X-Apogee-Refresh': 'true' })).status,
  ).toBe(401)
  await reports.flush()
  expect(
    sink.received
      .map(summarize)
      .map(({ project, operation, type }) => [project, operation, type].join(' '))
      .sort(),
  ).toEqual([
    'convex players:signOut Error',
    'convex systems:open Error',
    'server GET /callback RangeError',
    'server fleet.socket InvalidFleetJson',
    'server fleet.socket InvalidFleetOrbit',
    'server fleet.socket InvalidFleetScore',
    'server fleet.socket RangeError',
    'server fleet.socket UnexpectedFleetMessage',
    'server session.refresh SyntaxError',
  ])
  expect(
    sink.received.map(summarize).find(({ operation }) => operation === 'systems:open')?.tags.request,
  ).toBe('0123abcd')
  for (const { raw, headers } of sink.received) expect(raw + headers).not.toMatch(/secret/)
})

test('a server crash is reported before the process exits', async () => {
  const { sink } = await sinkReports()
  const taken = createServer().listen(0, '127.0.0.1')
  onTestFinished(() => void taken.close())
  await once(taken, 'listening')
  const child = spawn(process.execPath, ['server/start.ts'], {
    stdio: 'ignore',
    env: {
      ...sink.env,
      PATH: process.env.PATH,
      PORT: new URL(localServerURL(taken)).port,
      CONVEX_URL: 'https://example.convex.cloud',
      WORKOS_CLIENT_ID: 'client_test',
    },
  })
  await once(child, 'exit')
  expect(child.exitCode).toBe(1)
  expect(sink.received.map(summarize)).toMatchObject([
    { project: 'server', operation: 'process', tags: { code: 'EADDRINUSE' } },
  ])
})

test('no reporting outcome can change a flight', async () => {
  function fly(report?: (error: unknown) => void) {
    const session = createSession()
    session.dispatch({ type: 'launch', value: { site: 2, config: design(), auto: true } })
    for (let i = 0; i < 1800; i++) {
      session.tick()
      if (i % 100 === 0) report?.(new Error('Failure ' + i))
    }
    return JSON.stringify(session.snapshot())
  }
  const expected = fly()
  for (const mode of ['accept', 'quota', 'hang', 'refuse'] as const) {
    const { sink, reports } = await sinkReports(mode)
    const rejected = vi.fn()
    process.on('unhandledRejection', rejected)
    let n = 0
    expect(fly((error) => reports.report('flight' + n++, error))).toBe(expected)
    await expect.poll(() => sink.received.length).toBeGreaterThan(0)
    if (mode === 'quota') {
      // A 429 holds later reports until Sentry's retry time.
      await reports.flush()
      const before = sink.received.length
      reports.report('later', new Error())
      await reports.flush()
      expect(sink.received.length).toBe(before)
    }
    process.off('unhandledRejection', rejected)
    expect(rejected).not.toHaveBeenCalled()
  }
})

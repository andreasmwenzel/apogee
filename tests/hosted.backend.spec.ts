import { expect, test, vi } from 'vitest'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { accountFixture } from './account-fixture.ts'
import { accounts, type Identity } from '../server/identity.ts'
import { convexSystems } from '../server/systems.ts'
import { required } from '../src/required.ts'

test('each Convex call uses the current session token and keeps refresh credentials private', async () => {
  const url = 'https://example.convex.cloud'
  const provider = accounts('http://localhost:3000', 'client_test', url)
  const systems = convexSystems(url)
  const requests: Request[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    requests.push(new Request(input, init))
    return Response.json({ status: 'success', value: null })
  })
  const login = {
    subject: 'owner',
    sessionId: 'login',
    token: 'initial',
    refreshToken: 'private-key',
    expires: Date.now() + 600000,
  }
  const renewed = { ...login, token: 'renewed' }
  await provider.signIn(login)
  await provider.current(renewed)
  await provider.rename(renewed, 'Jo')
  await systems.change(renewed, { name: 'Ares', mode: 'career' })
  await systems.change(renewed, { id: 'test' })
  expect(requests.map((r) => r.headers.get('Authorization'))).toEqual([
    'Bearer initial',
    'Bearer renewed',
    'Bearer renewed',
    'Bearer renewed',
    'Bearer renewed',
  ])
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(url)
    expect(await request.text()).not.toContain(login.refreshToken)
  }
})

test('live access ends when refresh returns a different pilot', async ({ onTestFinished }) => {
  const credentials: Identity = {
    subject: 'owner',
    sessionId: 'login',
    token: 'token',
    refreshToken: 'rotate',
    expires: Date.now() + 600000,
  }
  const change = vi.fn(async () => true)
  const stop = vi.fn()
  const { server, origin } = await accountFixture(
    {
      change,
      watch(token, update) {
        void token(false).then(() => update({ pilot: 'Jo', systems: [] }))
        return stop
      },
    },
    {
      finish: async () => credentials,
      refresh: async (prior) => ({ ...prior, subject: 'other', expires: Date.now() + 600000 }),
    },
  )
  onTestFinished(() => {
    server.closeAllConnections()
    server.close()
  })
  const request = (path: string, cookie = '', body?: string) =>
    fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'manual',
      headers: { cookie, origin },
      body,
    })
  expect((await request('/systems/events')).status).toBe(401)
  expect((await request('/systems', '', 'name=Denied')).status).toBe(401)
  const login = await request('/login')
  const callback = await request(
    required(login.headers.get('location')),
    required(login.headers.get('set-cookie')).split(';')[0],
  )
  const cookie = required(callback.headers.getSetCookie().find((value) => value.startsWith('apogee='))).split(
    ';',
  )[0]
  const account = await request('/account', cookie, 'name=Nova')
  expect(await account.text()).toContain('Nova')
  const stream = await request('/systems/events', cookie)
  expect(stream.headers.get('cache-control')).toContain('no-store')
  const reader = required(stream.body).pipeThrough(new TextDecoderStream()).getReader()
  let events = ''
  while (!events.includes('data: ')) {
    const chunk = await reader.read()
    if (chunk.done) throw Error('Missing first system list')
    events += chunk.value
  }
  const view = required(events.match(/^id: (.+)$/m)?.[1])
  expect((await request('/systems', cookie, 'view=wrong&id=1')).status).toBe(403)
  expect((await request('/systems', cookie, 'view=' + view + '&mode=invalid&name=Ares')).status).toBe(400)
  expect(change).not.toHaveBeenCalled()
  expect((await request('/systems', cookie, 'view=' + view + '&mode=career&name=Ares')).status).toBe(204)
  expect(change).toHaveBeenCalledWith(credentials, { name: 'Ares', mode: 'career' })

  const socket = new WebSocket(origin.replace('http', 'ws') + '/fleet?room=test&scale=1', {
    origin,
    headers: { cookie },
  })
  onTestFinished(() => socket.terminate())
  await once(socket, 'open')
  const closed = once(socket, 'close')
  credentials.expires = Date.now()
  expect((await request('/systems', cookie, 'view=' + view + '&id=1')).status).toBe(401)
  await closed
  expect((await reader.read()).value).toContain('event: signedout')
  expect(stop).toHaveBeenCalledOnce()
  expect(change).toHaveBeenCalledOnce()
  expect((await request('/account', cookie)).status).toBe(401)
})

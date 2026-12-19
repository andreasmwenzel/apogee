import { expect, test, vi } from 'vitest'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { accountFixture } from './account-fixture.ts'
import { accounts, type Identity } from '../server/identity.ts'
import { required } from '../src/required.ts'

test('each Convex call uses the current session token and keeps refresh credentials private', async () => {
  const url = 'https://example.convex.cloud'
  const provider = accounts('http://localhost:3000', 'client_test', url)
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
  await provider.revoke(renewed)
  expect(requests.map((r) => r.headers.get('Authorization'))).toEqual([
    'Bearer initial',
    'Bearer renewed',
    'Bearer renewed',
  ])
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(url)
    expect(await request.text()).not.toContain(login.refreshToken)
  }
})

test('user invitation links preserve the token and signed-out users cannot open admin', async ({
  onTestFinished,
}) => {
  const begin = vi.fn(async () => ({ url: '/callback', state: 'state', codeVerifier: 'verifier' }))
  const { server, origin } = await accountFixture(undefined, { begin })
  onTestFinished(() => {
    server.closeAllConnections()
    server.close()
  })
  const login = await fetch(origin + '/login?invitation_token=test%2Btoken', { redirect: 'manual' })
  expect(login.status).toBe(303)
  expect(begin).toHaveBeenCalledWith('test+token')
  expect((await fetch(origin + '/admin')).status).toBe(401)
})

test('live access ends when refresh returns a different pilot', async ({ onTestFinished }) => {
  const credentials: Identity = {
    subject: 'owner',
    sessionId: 'login',
    token: 'token',
    refreshToken: 'rotate',
    expires: Date.now() + 600000,
  }
  const revoke = vi.fn(async () => {})
  const { server, origin } = await accountFixture(undefined, {
    finish: async () => credentials,
    revoke,
    refresh: async (prior) => ({ ...prior, subject: 'other', expires: Date.now() + 600000 }),
  })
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
  expect((await request('/token', '', '')).status).toBe(401)
  const login = await request('/login')
  const callback = await request(
    required(login.headers.get('location')),
    required(login.headers.get('set-cookie')).split(';')[0],
  )
  const cookie = required(callback.headers.getSetCookie().find((value) => value.startsWith('apogee='))).split(
    ';',
  )[0]
  expect(await (await request('/session', cookie)).text()).toContain('view')
  const disabled = new WebSocket(origin.replace('http', 'ws') + '/cooperative?' + 'a'.repeat(32), {
    origin,
    headers: { cookie },
  })
  await expect(once(disabled, 'open')).rejects.toThrow()
  const socket = new WebSocket(origin.replace('http', 'ws') + '/fleet?room=test', {
    origin,
    headers: { cookie },
  })
  onTestFinished(() => socket.terminate())
  await once(socket, 'open')
  const closed = once(socket, 'close')
  credentials.expires = Date.now()
  expect(await (await request('/session', cookie)).text()).toBe('null')
  await closed
  expect(revoke).toHaveBeenCalledOnce()
  expect((await request('/account', cookie)).status).toBe(401)
})

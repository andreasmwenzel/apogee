import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { accounts } from '../server/identity.ts'
import { accountFixture } from './account-fixture.ts'

void test('AuthKit starts a fresh PKCE exchange for the configured callback', async () => {
  const provider = accounts('http://localhost:3000', 'client_isolated', 'https://example.convex.cloud')
  const login = await provider.begin()
  const url = new URL(login.url)
  assert.equal(url.origin, 'https://api.workos.com')
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/callback')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('state'), login.state)
  assert.ok(!login.url.includes(login.codeVerifier))
  assert.notEqual((await provider.begin()).state, login.state)
})

void test('private play requires admission and sign-out revokes the cookie and open sockets', async (t) => {
  const { server, origin } = await accountFixture()
  t.after(() => {
    server.close()
  })
  const request = (path: string, cookie = '', body?: string, source = origin) =>
    fetch(origin + path, {
      redirect: 'manual',
      method: body === undefined ? 'GET' : 'POST',
      headers: { cookie, origin: source },
      body,
    })
  async function login(code: string) {
    const result = await request('/login')
    const loginCookie = result.headers.get('set-cookie')?.split(';')[0]
    assert.ok(loginCookie)
    return request('/callback?code=' + code + '&state=state', loginCookie)
  }
  assert.equal((await request('/account')).status, 401)
  assert.equal((await request('/play')).status, 401)
  assert.equal((await request('/callback?code=owner&state=state')).status, 400)
  assert.equal((await login('visitor')).status, 403)
  const signed = await login('owner')
  const cookie = signed.headers.getSetCookie().find((x) => x.startsWith('apogee='))
  assert.ok(cookie && cookie.includes('HttpOnly') && !cookie.includes('secret'))
  const key = cookie.split(';')[0]
  const response = await request('/session', key)
  const session = await response.text()
  assert.doesNotMatch(session, /secret/)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const view = session.match(/"view":"([a-f0-9]+)"/)?.[1]
  assert.ok(view)
  const token = (cookie: string, source = origin) =>
    fetch(origin + '/token', {
      method: 'POST',
      headers: { cookie, origin: source, 'X-Apogee-View': view },
    })
  assert.equal((await token(key, 'https://example.org')).status, 403)
  assert.equal((await request('/token', key, '')).status, 403)
  assert.equal(await (await token(key)).text(), 'secret-token')
  const second = (await login('owner')).headers
    .getSetCookie()
    .find((x) => x.startsWith('apogee='))
    ?.split(';')[0]
  assert.ok(second && second !== key)
  assert.equal((await token(second)).status, 403)
  const ws = new WebSocket(origin.replace('http', 'ws') + '/fleet?room=test&scale=1', {
    origin,
    headers: { cookie: key },
  })
  t.after(() => ws.terminate())
  await once(ws, 'open')
  const closed = once(ws, 'close')
  const logout = await request('/logout', key, '')
  assert.equal(logout.headers.get('location'), '/')
  await closed
  assert.equal((await request('/account', key)).status, 401)
  assert.equal((await token(key)).status, 401)
  assert.match(await (await request('/session', second)).text(), /view/)
})

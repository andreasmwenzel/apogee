import assert from 'node:assert/strict'
import { randomUUID, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { accountFixture } from './account-fixture.ts'
import { convexSystems } from '../server/systems.ts'
import { accounts, type Identity } from '../server/identity.ts'

// Run via npm run test:systems from a disposable Convex deployment.
const env = parseEnv(readFileSync('.env.local', 'utf8'))
const url = env.VITE_CONVEX_URL || env.CONVEX_URL
assert.ok(url)
assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname))
const key = readFileSync('test.pem')
const clientId = 'client_apogee_isolated_test'
const backend = accounts('http://localhost', clientId, url)

function issue(sessionId: string): Identity {
  const subject = 'user_test_owner'
  const now = Math.floor(Date.now() / 1000)
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = {
    sub: subject,
    sid: sessionId,
    iss: 'https://api.workos.com/',
    client_id: clientId,
    aud: clientId,
    iat: now,
    exp: now + 600,
    jti: randomUUID(),
  }
  const data = encode({ alg: 'RS256', kid: 'test', typ: 'JWT' }) + '.' + encode(claims)
  return {
    subject,
    sessionId,
    expires: claims.exp * 1000,
    token: data + '.' + sign('sha256', Buffer.from(data), key).toString('base64url'),
    refreshToken: randomUUID(),
  }
}

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
export const issued: Identity[] = []
export let renewed = 0
const store = convexSystems(url)
export const { server, origin } = await accountFixture(store, {
  finish: async () => {
    const identity = issue(randomUUID())
    issued.push(identity)
    return identity
  },
  signIn: (id) => backend.current(id),
  current: (id) => backend.current(id),
  rename: (id, name) => backend.rename(id, name),
  refresh: async (identity) => {
    renewed++
    return issue(identity.sessionId)
  },
})

if (import.meta.main) {
  console.error('Local pilot demo at ' + origin + '/login')
  console.error('Open this URL in two browser profiles. Ctrl+C discards the test database.')
}

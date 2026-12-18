import assert from 'node:assert/strict'
import { randomUUID, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import type { Identity } from '../server/identity.ts'

// Shared by the hosted and direct browser tests in a disposable Convex deployment.
const env = parseEnv(readFileSync('.env.local', 'utf8'))
const deployment = env.VITE_CONVEX_URL || env.CONVEX_URL
assert.ok(deployment)
export const url = deployment
assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname))
process.env.APOGEE_ROOM_KEY = readFileSync('room-key', 'utf8')
const key = readFileSync('test.pem')
export const clientId = 'client_apogee_isolated_test'

export function issue(sessionId: string, subject = 'user_test_owner', lifetime = 600): Identity {
  const now = Math.floor(Date.now() / 1000)
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = {
    sub: subject,
    sid: sessionId,
    iss: 'https://api.workos.com/',
    client_id: clientId,
    aud: clientId,
    iat: now,
    exp: now + lifetime,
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

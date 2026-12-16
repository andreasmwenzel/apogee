import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { Systems } from '../server/systems.ts'
import { hostedServer } from '../server/hosted.ts'
import type { Accounts, Identity, Player } from '../server/identity.ts'
import { localServerURL } from './browser-helpers.ts'

export async function accountFixture(systems?: Systems, overrides?: Partial<Accounts>) {
  const player: Player = { id: 'player_1', displayName: 'Kit', role: 'admin' }
  const credentials: Identity = {
    subject: 'owner',
    sessionId: 'sid',
    expires: Date.now() + 600000,
    token: 'secret-token',
    refreshToken: 'secret-refresh',
  }
  const provider: Accounts = {
    begin: async () => ({
      state: 'state',
      codeVerifier: 'verifier',
      url: '/callback?state=state&code=owner',
    }),
    finish: async (code, verifier) => {
      assert.equal(verifier, 'verifier')
      return { ...credentials, subject: code }
    },
    refresh: async () => null,
    signIn: async (identity) => (identity.subject === 'owner' ? player : null),
    current: async () => player,
    rename: async (_, displayName) => Object.assign(player, { displayName }),
    logout: () => '/',
    ...overrides,
  }
  const listener = createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const origin = localServerURL(listener)
  listener.close()
  await once(listener, 'close')
  const server = hostedServer(origin, provider, systems).listen(Number(new URL(origin).port), '127.0.0.1')
  await once(server, 'listening')
  return { server, origin }
}

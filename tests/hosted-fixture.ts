import { randomUUID } from 'node:crypto'
import { issue, clientId, url } from './isolated-identity.ts'
import { accountFixture } from './account-fixture.ts'
import { accounts, type Identity } from '../server/identity.ts'

const backend = accounts('http://localhost', clientId, url)
export const issued: Identity[] = []
export let renewed = 0
const lifetime = import.meta.main ? 600 : 12
export const { server, origin } = await accountFixture(url, {
  finish: async (code) => {
    const identity = issue(randomUUID(), code === 'guest' ? 'user_test_guest' : undefined, lifetime)
    issued.push(identity)
    return identity
  },
  signIn: (id) => backend.current(id),
  current: (id) => backend.current(id),
  revoke: (id) => backend.revoke(id),
  refresh: async (identity) => {
    renewed++
    return issue(identity.sessionId, identity.subject, lifetime)
  },
})

if (import.meta.main) {
  console.error('Local pilot demo at ' + origin + '/login')
  console.error('Open this URL in two browser profiles. Ctrl+C discards the test database.')
}

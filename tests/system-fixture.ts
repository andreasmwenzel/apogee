import { randomUUID } from 'node:crypto'
import { issue, clientId, url } from './isolated-identity.ts'
import { accountFixture } from './account-fixture.ts'
import { convexSystems } from '../server/systems.ts'
import { accounts, type Identity } from '../server/identity.ts'

const backend = accounts('http://localhost', clientId, url)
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

import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import sirv from 'sirv'
import { localServerURL } from './browser-helpers.ts'
import { issue, url } from './isolated-identity.ts'

// Only static assets and synthetic credentials. All application traffic goes to Convex.
const assets = sirv('experiments/direct/build', { single: true })
export const server = createServer((req, res) => {
  if (req.headers.host !== new URL(origin).host) return res.writeHead(403).end()
  if (req.url === '/config') return res.end(url)
  if (
    req.method === 'POST' &&
    req.headers.origin === origin &&
    (req.url === '/owner' || req.url === '/visitor')
  ) {
    const subject = req.url === '/owner' ? 'user_test_owner' : 'user_visitor'
    res.setHeader('Cache-Control', 'no-store')
    // In tests, trigger the client's scheduled refresh (10 seconds before expiry).
    return res.end(issue(randomUUID(), subject, import.meta.main ? 600 : 12).token)
  }
  if (req.method !== 'GET') return res.writeHead(405).end()
  assets(req, res)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
export const origin = localServerURL(server)

if (import.meta.main) {
  console.error('Open ' + origin + ' in two browser profiles and choose Pilot in both.')
  console.error('Ctrl+C discards this local demo and its data.')
}

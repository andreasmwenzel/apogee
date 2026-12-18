// Standalone playtest only. Serve a production build, with no account,
// workshop or hosted database routes. Each visit starts a private run.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import sirv from 'sirv'
import { serveCooperative } from '../../../server/cooperative.ts'
import { stationRun } from './scenario.ts'

const assets = sirv('dist')
const briefing = readFileSync(new URL('briefing.html', import.meta.url), 'utf8')
const game = readFileSync('dist/index.html', 'utf8')
const server = createServer((req, res) => {
  const path = req.url?.split('?')[0]
  if (path === '/' || path === '/fly') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    })
    // The game reads the key at startup. Reloading gets a fresh room even
    // when the previous browser socket is still closing.
    const key = randomBytes(16).toString('hex')
    res.end(
      path === '/'
        ? briefing
        : game.replace(
            '<head>',
            "<head><script>history.replaceState(null,'','/fly?mission=" + key + "')</script>",
          ),
    )
    return
  }
  assets(req, res)
})
serveCooperative(server, 'local', () => console.error('Station run stopped'), stationRun)
server.listen(Number(process.argv[2] ?? 4799), '127.0.0.1')

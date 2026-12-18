// Standalone playtest only. Serve a production build, with no account,
// workshop or hosted database routes. Each visit starts a private run.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import sirv from 'sirv'
import { serveCooperative } from '../../../server/cooperative.ts'
import { Scenario } from '../scenarios/run.ts'
import { catalog } from '../scenarios/catalog.ts'

const assets = sirv('dist')
const briefing = readFileSync(new URL('briefing.html', import.meta.url), 'utf8')
const game = readFileSync('dist/index.html', 'utf8')
const menu = catalog
  .map(({ id, title }) => {
    if (!/^[a-z0-9-]+$/.test(id) || /[<&]/.test(title)) throw Error('Invalid menu item')
    return '<a href="/' + id + '">' + title + ' →</a>'
  })
  .join(' ')
if (catalog.length > 256 || new Set(catalog.map((e) => e.id)).size !== catalog.length)
  throw Error('Invalid scenario registry')
const server = createServer((req, res) => {
  const path = req.url?.split('?')[0] ?? ''
  const route = catalog.findIndex((e) => '/' + e.id === path)
  if (path === '/' || route >= 0) {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    })
    // The game reads the key at startup. Reloading gets a fresh room even
    // when the previous browser socket is still closing.
    const key = route.toString(16).padStart(2, '0') + randomBytes(15).toString('hex')
    res.end(
      path === '/'
        ? briefing.replace('<!-- scenarios -->', menu)
        : game.replace(
            '<head>',
            "<head><script>history.replaceState(null,'', '" + path + '?mission=' + key + "')</script>",
          ),
    )
    return
  }
  assets(req, res)
})
serveCooperative(
  server,
  'local',
  () => console.error('Station run stopped'),
  (room, pilot, key) =>
    new Scenario((catalog[parseInt(key.slice(0, 2), 16)] ?? catalog[0]).setup, room, pilot).afterTick,
)
server.listen(Number(process.argv[2] ?? 4799), '127.0.0.1')

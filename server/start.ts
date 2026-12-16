import { serveWorlds } from './worlds.ts'
import { createServer } from 'node:http'
import sirv from 'sirv'
import { serveFleet } from './fleet.ts'

const server = createServer(sirv('dist', { etag: true }))
serveFleet(server)
const closeWorlds = serveWorlds(server)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    closeWorlds()
    process.exit(0)
  })
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => {
  const address = server.address()
  if (address && typeof address !== 'string') console.log('Apogee listening on port ' + address.port)
})

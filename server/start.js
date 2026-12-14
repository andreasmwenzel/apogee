import { createServer } from 'node:http'
import sirv from 'sirv'
import { serveFleet } from './fleet.js'

const server = createServer(sirv('dist', { etag: true }))
serveFleet(server)
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => {
  console.log('Apogee listening on port ' + server.address().port)
})

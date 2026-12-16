import { convexSystems } from './systems.ts'
import { hostedServer } from './hosted.ts'
import { accounts } from './identity.ts'

const origin = process.env.APOGEE_ORIGIN ?? 'http://localhost:3000'
const clientId = process.env.WORKOS_CLIENT_ID
const convexUrl = process.env.CONVEX_URL
if (!clientId?.startsWith('client_') || !convexUrl) throw new Error('Missing hosted account configuration')

const server = hostedServer(origin, accounts(origin, clientId, convexUrl), convexSystems(convexUrl))
server.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1', () => {
  console.log('Apogee private play at ' + origin)
})

import { hostedServer } from './hosted.ts'
import { accounts } from './identity.ts'
import { serverReports } from './reports.ts'

const origin = process.env.APOGEE_ORIGIN ?? 'http://localhost:3000'
const clientId = process.env.WORKOS_CLIENT_ID
const convexUrl = process.env.CONVEX_URL
if (!clientId?.startsWith('client_') || !convexUrl) throw new Error('Missing hosted account configuration')

const reports = serverReports(process.env)
if (reports) {
  // Still crash, after a short chance to say why. A second failure exits at once.
  process.once('uncaughtException', (error) => {
    console.error(error)
    reports.report('process', error)
    void reports.flush().finally(() => process.exit(1))
  })
}
const server = hostedServer(origin, accounts(origin, clientId, convexUrl), convexUrl, reports)
server.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1', () => {
  console.log('Apogee private play at ' + origin)
})

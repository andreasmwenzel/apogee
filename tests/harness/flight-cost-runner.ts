import { createServer } from 'vite'
import { required } from '../../src/required.ts'
import { launchChrome, localServerURL } from '../browser-helpers.ts'
import { flightCost } from './flight-cost.ts'

async function desktop() {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, open: false },
    logLevel: 'error',
  })
  try {
    await server.listen()
    const browser = await launchChrome('canvas')
    try {
      const page = await browser.newPage()
      await page.goto(
        new URL('/tests/harness/flight-cost.ts', localServerURL(required(server.httpServer))).href,
      )
      return await page.evaluate(async () => {
        const module = await import('./flight-cost.ts')
        return module.flightCost()
      })
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}
console.table(process.argv.includes('--chrome') ? await desktop() : flightCost())

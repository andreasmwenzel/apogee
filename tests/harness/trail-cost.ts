// node tests/harness/trail-cost.ts. Isolate wake preparation and batched WebGL
// draws from flight, terrain and the HUD. Use the same Chrome backend for A/B.
import { createServer } from 'vite'
import { launchChrome, localServerURL } from '../browser-helpers.ts'
import { required } from '../../src/required.ts'

const server = await createServer({ configFile: false, server: { port: 0 }, logLevel: 'error' })
await server.listen()
try {
  const browser = await launchChrome('webgl')
  try {
    const page = await browser.newPage()
    await page.goto(localServerURL(required(server.httpServer)) + '/mark.svg')
    console.table(
      await page.evaluate(async () => {
        const { benchmark } = await import('../../tests/harness/trail-draw.ts')
        return benchmark()
      }),
    )
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}

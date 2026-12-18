import { firefox } from 'playwright'
import { createServer } from 'vite'
import { launchChrome, localServerURL } from '../../browser-helpers.ts'
import { required } from '../../../src/required.ts'
import { orbit } from './debris-orbit.ts'

const reference = orbit(1)
for (const p of reference)
  if ([60, 119, 300, 3600, 7200].includes(p.second)) console.log(p.second, p.error, p.verlet)
const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
})
await server.listen()
try {
  for (const name of ['Chrome', 'Firefox']) {
    const browser = name === 'Chrome' ? await launchChrome('canvas') : await firefox.launch()
    try {
      const page = await browser.newPage()
      await page.goto(localServerURL(required(server.httpServer)) + '/mark.svg')
      const actual = await page.evaluate(async () => {
        const { orbit } = await import('../../../tests/harness/launch/debris-orbit.ts')
        return orbit(6)
      })
      const errors = actual.map((p, i) =>
        Math.hypot(p.x - reference[i].x, p.y - reference[i].y, p.z - reference[i].z),
      )
      console.log(name, browser.version(), { at119: errors[1], max: Math.max(...errors) })
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}

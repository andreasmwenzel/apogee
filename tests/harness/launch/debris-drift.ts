import assert from 'node:assert/strict'
import { firefox } from 'playwright'
import { createServer } from 'vite'
import { launchChrome, localServerURL } from '../../browser-helpers.ts'
import { required } from '../../../src/required.ts'
import { orbit } from './debris-orbit.ts'

type Samples = ReturnType<typeof orbit>
function compare(label: string, a: Samples, b: Samples) {
  assert.deepEqual(
    a.map((p) => p.second),
    b.map((p) => p.second),
  )
  const distances = a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y, p.z - b[i].z))
  console.log(label, {
    at119Metres: distances[a.findIndex((p) => p.second === 119)],
    maxMetres: Math.max(...distances),
  })
}

const node = [orbit(1), orbit(6)]
compare('Node batch 1 vs 6', node[0], node[1])
for (const p of node[0])
  if ([60, 119, 300, 3600, 7200].includes(p.second))
    console.log({ second: p.second, analyticErrorMetres: p.error, verletErrorMetres: p.verlet })
let chrome: Samples[] | undefined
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
        return [orbit(1), orbit(6)]
      })
      const label = name + ' ' + browser.version()
      compare(label + ' batch 1 vs 6', actual[0], actual[1])
      for (const [i, batch] of [1, 6].entries()) {
        compare(label + ' vs Node, batch ' + batch, actual[i], node[i])
        if (chrome) compare(label + ' vs Chrome, batch ' + batch, actual[i], chrome[i])
      }
      if (name === 'Chrome') chrome = actual
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}

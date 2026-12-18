import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'vite'
import { collectErrors, launchChrome, localServerURL } from '../../browser-helpers.ts'
import { required } from '../../../src/required.ts'

interface Sample {
  age: number
  touched: number
  hidden: number
}
type Probe = Record<string, { radius: number; samples: Sample[] }[]>

// Pass a directory to keep the captures.
const out = process.argv[2]
if (out) await mkdir(out, { recursive: true })
const server = await createServer({
  configFile: false,
  server: { port: 0, host: '127.0.0.1' },
})
await server.listen()
const browser = await launchChrome('webgl')
try {
  const page = await browser.newPage({
    viewport: { width: 1480, height: 900 },
  })
  const errors = collectErrors(page, 'page-and-console')
  const base = localServerURL(required(server.httpServer)) + '/tests/harness/bursts/'
  const open = async (search: string) => {
    await page.goto(base + search)
    await page.waitForFunction('window.ready')
  }
  for (const air of [1, 0]) {
    const name = air ? 'air' : 'vacuum'
    await open(`?mode=sheet&air=${air}`)
    assert.equal(await page.locator('figure').count(), 2)
    if (out)
      await page.screenshot({
        path: `${out}/sheet-${name}.png`,
        fullPage: true,
      })
    const probe = await page.evaluate<Probe>('window.bursts.probe()')
    for (const [renderer, rows] of Object.entries(probe))
      for (const { radius, samples } of rows) {
        const at = (age: number) => required(samples.find((s) => s.age === age))
        const label = `${renderer} ${name} r=${radius}`
        assert.ok(at(0.05).touched > 0.02, label + ' flashes')
        // A burst is local. It may wash out the failed part, never the frame.
        assert.ok(Math.max(...samples.map((s) => s.hidden)) < 0.2, label + ' stays local')
        assert.equal(at(2).touched, 0, label + ' ends')
        if (!air) assert.ok(at(1.5).touched < 0.002, label + ' leaves no smoke in vacuum')
      }
    console.log(
      JSON.stringify({
        air,
        coverage: Object.fromEntries(
          Object.entries(probe).map(([renderer, rows]) => [
            renderer,
            rows.map(({ radius, samples }) => ({
              radius,
              touched: samples.map((s) => +s.touched.toFixed(3)),
              hidden: samples.map((s) => +s.hidden.toFixed(3)),
            })),
          ]),
        ),
        timing: await page.evaluate('window.bursts.timing()'),
      }),
    )
    for (const time of [0.1, 0.45, 0.8, 1.4]) {
      await open(`?mode=scene&air=${air}&time=${time}`)
      if (out) await page.locator('main').screenshot({ path: `${out}/stack-${name}-${time}.png` })
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}

import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'
import { collectErrors, launchChrome, localServerURL } from '../browser-helpers.ts'
import { required } from '../../src/required.ts'
import { replay, select } from './structure-cases.ts'

const { values } = parseArgs({
  options: {
    case: { type: 'string' },
    frame: { type: 'string', multiple: true },
    renderer: { type: 'string' },
    out: { type: 'string', default: 'test-results/structure' },
  },
})
const runs = select(values.case, values.frame)
const renderers = (['canvas', 'webgl'] as const).filter(
  (r) => values.renderer == null || values.renderer === r,
)
assert.ok(renderers.length, 'Choose --renderer canvas or webgl')
await mkdir(values.out, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
try {
  await server.listen()
  const origin = localServerURL(required(server.httpServer))
  for (const renderer of renderers) {
    const browser = await launchChrome(renderer)
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
      const errors = collectErrors(page, 'page-and-console')
      for (const { scenario, frame } of runs) {
        const result = replay(scenario, frame)
        const { data } = result
        const file = join(values.out, [scenario, frame, renderer].join('-'))
        console.log('Checking', file)
        // Exercise the real Step button across the requested boundary.
        const url = new URL('/tests/structure.html', origin)
        url.searchParams.set('case', scenario)
        url.searchParams.set('frame', String(Math.max(0, frame - 1)))
        await page.goto(url.href)
        await page.locator('main[data-ready=true]').waitFor()
        if (frame) await page.getByRole('button', { name: 'Step', exact: true }).click()
        await page.evaluate(async () => {
          await document.fonts.ready
        })
        const clock = await page.locator('.clock').innerText()
        assert.ok(clock.includes((renderer === 'webgl' ? 'WebGL' : 'Canvas') + ' · ' + frame + ' /'), clock)
        assert.ok(clock.includes(data.time.toFixed(3) + ' s'), clock)
        assert.equal(await page.locator('h1').innerText(), result.inputs.name)
        const panel = await page.locator('aside').innerText()
        for (const reading of [
          data.volts.toFixed(0) + ' V',
          (data.delivery * 100).toFixed(1) + '%',
          (data.thrust / 1000).toFixed(1) + ' kN',
          data.used.toFixed(1) + ' kg',
          (data.q / 1000).toFixed(1) + ' kPa',
          ((data.rate * 180) / Math.PI).toFixed(1) + '°/s',
        ]) {
          assert.ok(panel.split('\n').includes(reading), reading + ' missing from ' + panel)
        }
        const cards = await page.locator('section article').allInnerTexts()
        assert.equal(cards.length, data.fins.length)
        for (const [i, fin] of data.fins.entries()) {
          assert.ok(cards[i].split('\n').includes(fin.side + ' fin'), cards[i])
          assert.ok(cards[i].split('\n').includes(fin.temperature.toFixed(0) + ' K'), cards[i])
          assert.ok(
            cards[i].split('\n').includes(fin.lost == null ? fin.id : fin.lost.toFixed(3) + ' s'),
            cards[i],
          )
        }
        assert.deepEqual(errors, [])
        await page.screenshot({ path: file + '.png' })
        await writeFile(
          file + '.json',
          JSON.stringify({ ...result, renderer, browser: browser.version(), clock, panel, cards }, null, 2) +
            '\n',
        )
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}

import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import { required } from '../../../src/required.ts'
import { collectErrors, launchChrome, localServerURL } from '../../browser-helpers.ts'
import { installFlightDriver } from '../../flight-driver.ts'
import { loadFlight } from '../load-flight.ts'
import { descent } from './flight.ts'

const output = process.argv[2] ?? 'test-results/landing'
await mkdir(output, { recursive: true })
const viewport = { width: 1440, height: 940 }
const browser = await launchChrome(process.argv.includes('--canvas') ? 'canvas' : 'webgl')
try {
  const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  try {
    const page = await browser.newPage({ viewport })
    const errors = collectErrors(page, 'page')
    await page.goto(localServerURL(required(server.httpServer)) + '/tests/harness/chamber/')
    for (const [preset, tick, name] of [
      ['Pad landing', 97, 'pad'],
      ['Ice landing', 2205, 'ice'],
      ['Hillside', 95, 'slope'],
      ['Tip test', 450, 'tip'],
      ['Tip test', 570, 'flank'],
      ['Side load', 20, 'shear'],
      ['Hard drop', 18, 'stroke'],
      ['Direct hit', 690, 'direct'],
      ['Glancing hit', 960, 'glancing'],
      ['Rupture', 109, 'shock'],
      ['Rupture', 430, 'fragments'],
    ] as const) {
      await page.getByText(preset, { exact: true }).click()
      await page.locator('#time').fill(String(tick))
      await page.screenshot({ path: join(output, name + '.png'), fullPage: true })
    }
    assert.deepEqual(errors, [])
    await page.close()
  } finally {
    await server.close()
  }
  for (const [id, drift, down, name] of [
    [2, 1, 2, 'terra'],
    [5, 3, 2, 'nix'],
    [6, 3, 2, 'selene'],
    [2, 0, 26, 'crush'],
  ] as const) {
    const page = await browser.newPage({ viewport, offline: true })
    const errors = collectErrors(page, 'page-and-console')
    const run = await installFlightDriver(page, { first: true })
    await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
    await run(3)
    const session = descent(id, drift, down)
    const f = required(session.state.f)
    for (let i = 0; i < 1800 && !f.landed && !f.end; i++) session.tick()
    assert.ok(f.landed)
    await loadFlight(page, session)
    await run(4)
    await page.locator('#startup').waitFor({ state: 'detached', timeout: 5000 })
    const log = await page.locator('.surfaceLog').innerText({ timeout: 5000 })
    assert.ok(log.includes(required(f.touchdown?.outcome)), log)
    await page.screenshot({ path: join(output, name + '.png') })
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}

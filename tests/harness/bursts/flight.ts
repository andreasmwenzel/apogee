import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { launchChrome, collectErrors } from '../../browser-helpers.ts'
import { installFlightDriver } from '../../flight-driver.ts'
import { loadFlight } from '../load-flight.ts'
import { descent } from '../chamber/flight.ts'
import { required } from '../../../src/required.ts'

const output = process.argv[2] ?? 'test-results/impacts'
await mkdir(output, { recursive: true })
const renderer = process.argv.includes('--canvas') ? 'canvas' : 'webgl'
const browser = await launchChrome(renderer)
try {
  for (const [name, down, pitch] of [
    ['survive', 26, 0],
    ['terminal', 45, 0],
    ['separate', 25, Math.PI],
  ] as const) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
    const errors = collectErrors(page, 'page-and-console')
    const run = await installFlightDriver(page, { first: true, frameMs: 1000 / 60 })
    await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
    await run(4)
    const session = descent(2, 0, down)
    const f = required(session.state.f)
    f.pitch = pitch
    if (pitch) {
      f.gear = false
      f.rate = 0.5
    }
    await loadFlight(page, session)
    await run(4)
    await page.locator('#startup').waitFor({ state: 'detached', timeout: 5000 })
    for (const [frames, frame] of [
      [4, 'hit'],
      [13, 'break'],
      [25, 'after'],
    ] as const) {
      await run(frames)
      await page.screenshot({ path: join(output, renderer + '-' + name + '-' + frame + '.png') })
    }
    if (name === 'survive') await page.locator('.surfaceLog').waitFor({ timeout: 4000 })
    else assert.ok(await page.locator('body.breaking').count())
    if (name !== 'survive') {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await run(2)
      await page.screenshot({ path: join(output, renderer + '-' + name + '-static.png') })
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}

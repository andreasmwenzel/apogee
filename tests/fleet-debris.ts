import { compareWorker } from './harness/fleet-worker.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { departure } from './harness/debris-fleet.ts'
import { launchChrome, collectErrors } from './browser-helpers.ts'
import { installFlightDriver } from './flight-driver.ts'
import { parseVessel } from '../src/fleet/registry.ts'
import { required } from '../src/required.ts'

const { db, board } = departure()
const { world, pilot } = board()
world.park(pilot)
const target = world.fleet[0]
const records = Array.from({ length: db.length }, (_, i) => {
  const key = required(db.key(i))
  return [key, required(db.getItem(key))]
})
for (const renderer of ['canvas', 'webgl'] as const) {
  const browser = await launchChrome(renderer)
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 800 } })
    const errors = collectErrors(page, 'page')
    const run = await installFlightDriver(page, { frameMs: 200 })
    await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
    await page.evaluate((entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    }, records)
    await page.reload()
    if (renderer === 'canvas') await compareWorker(page, records, target.id)
    await run('tracking', 'take-' + target.id, 'pause', 10)
    const stored = await page.evaluate((id) => localStorage.getItem('apogee-vessel-v1-' + id), target.id)
    const saved = required(parseVessel(required(stored)))
    assert.ok(Math.abs(saved.checkpoint.flight.t - 2.8) < 1e-7)
    console.log(renderer, 'restored motor strike at 2.8 s')
    assert.ok(saved.history.some((e) => e.text.includes('Debris')))
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}

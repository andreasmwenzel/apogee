import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { launchChrome } from '../tests/browser-helpers.ts'
import { openFlightView } from '../tests/vehicle.ts'

// Read the final HUD outside the timed region. Each file gets a fresh browser context.
const files = process.argv.slice(2)
const mapOnly = files[0] === '--map-only'
if (mapOnly) files.shift()
if (!files.length) files.push('dist/Apogee.html')
const browser = await launchChrome('canvas')
const expected = new Map<string, string>()
try {
  console.log(browser.version())
  for (const file of files) {
    const { page, play, errors } = await openFlightView(browser, 'reduce', file)
    async function sample(action: 'workshop' | 'world' | 'ship' | 'flight' | 'edit') {
      const result = await page.evaluate((action) => {
        const driver = window.flightDriver
        if (!driver) throw Error('Missing clock')
        const input = document.querySelector<HTMLInputElement>('#dv-prograde')
        if (action === 'edit') input?.focus()
        const frame = (i: number) => {
          if (action === 'edit') {
            if (!input || document.activeElement !== input) throw Error('Lost maneuver input')
            input.value = String(10 + (i % 9))
            input.dispatchEvent(new Event('input', { bubbles: true }))
          }
          if (action === 'workshop') driver.run([i % 2 ? 'category-pod' : 'category-tank', 17])
          else driver.advance(1, action === 'world' || action === 'ship' ? 110 : 17)
        }
        for (let i = 0; i < 24; i++) frame(i)
        const times = []
        for (let i = 0; i < 120; i++) {
          const start = performance.now()
          frame(i)
          times.push(performance.now() - start)
        }
        times.sort((a, b) => a - b)
        const hud = document.querySelector('#hud')
        if (!hud) throw Error('Missing HUD')
        // The shared flight deck moved the instruments relative to the guidance panel.
        const text =
          action === 'flight'
            ? [
                hud.querySelector('.instruments')?.textContent,
                ...Array.from(hud.children)
                  .filter((panel) => !panel.matches('.instruments'))
                  .map((panel) => panel.textContent),
              ]
            : hud.textContent
        return {
          median: times[59],
          p95: times[113],
          overBudget: times.filter((t) => t > 1000 / 60).length,
          output: [text, document.querySelector<HTMLSelectElement>('#world')?.value],
        }
      }, action)
      const digest = createHash('sha256').update(JSON.stringify(result.output)).digest('hex')
      assert.equal(digest, expected.get(action) ?? digest, action + ' HUD changed')
      expected.set(action, digest)
      console.log(file, action, result.median.toFixed(2), result.p95.toFixed(2), result.overBudget)
    }
    await play(0, 'build', 100)
    if (!mapOnly) await sample('workshop')
    await play('pad', 'map', 'previewReset', 100)
    await sample('world')
    await page.selectOption('#world', 'meridian')
    await sample('ship')
    if (!mapOnly) {
      await play('pad', 'flightPlan', 'pilot-assist', 'acceptPlan')
      // Older standalone builds require three seconds of countdown before warp.
      if (await page.locator('[data-do=launch]').count()) await play('launch', ...Array<number>(12).fill(250))
      else await play('stage')
      await play('warp', 'warp', 'warp', ...Array<number>(46).fill(250))
      await sample('flight')
      await play('map', 'pause', 'maneuver', 100)
      await sample('edit')
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}

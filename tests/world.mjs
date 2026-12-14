import { assemble, referenceStack } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-webgl'] })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  await page.addInitScript(() => {
    let q = [],
      now
    window.requestAnimationFrame = (fn) => q.push(fn)
    window.run = (...steps) => {
      for (const step of steps) {
        if (typeof step === 'number') {
          now ??= performance.now()
          for (let i = 0; i < step; i++) {
            now += 250
            const calls = q
            q = []
            calls.forEach((fn) => fn(now))
          }
        } else {
          const root = document.querySelector('dialog[open]') || document
          const btn = [
            ...root.querySelectorAll(step.startsWith('.') ? step : '[data-do="' + step + '"]'),
          ].find((b) => b.getClientRects().length)
          if (!btn || btn.disabled) throw Error(step + ' unavailable ' + document.body.innerText.slice(-500))
          btn.click()
        }
      }
    }
  })
  await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(page)
  const run = (...steps) => page.evaluate((args) => run(...args), steps)
  const records = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('apogee-vessel-v1-'))
        .map((k) => JSON.parse(localStorage[k]))
        .sort((a, b) => a.number - b.number),
    )
  const orbit = ['launch', 12, 'warp', 'warp', 'warp', 34]
  await run('launch', 12, 8, 'tracking')
  const [manual] = await records()
  assert.equal(manual.checkpoint.flight.auto, false)
  await run('close')
  assert.equal(await page.locator('.pilotCue,[data-do=auto]').count(), 0)
  assert.match(await page.locator('.motion').innerText(), /Vertical/)
  await run('director')
  assert.equal(await page.locator('[data-do=auto]').count(), 1)
  await page.screenshot({ path: '/tmp/apogee-manual.jpg' })
  await run('settings', 'coach', 'close', 1)
  assert.equal(await page.locator('.pilotCue').count(), 1)
  await run('settings', 'manual', 'close', 1)
  assert.equal(await page.locator('.pilotCue').count(), 0)
  await run('tracking', 'spaceCenter')
  await page.evaluate(() => {
    localStorage.clear()
    localStorage.setItem('apogee-v1', JSON.stringify({ auto: true }))
  })
  await page.reload()
  await assemble(page)
  await run('flightPlan')
  assert.equal(await page.locator('[data-do=pilot-manual]').getAttribute('aria-pressed'), 'true')
  await run('pilot-assist', 'acceptPlan', ...orbit, 'tracking')
  const [one] = await records()
  assert.equal(one.mode, 'coast')
  await run('newCraft')
  assert.equal(await page.locator('.emptyBay').count(), 1)
  await run(...referenceStack, 'paint-2', 'pad', ...orbit, 'tracking')
  const [, two] = await records()
  assert.equal(two.mode, 'coast')
  assert.notEqual(one.name, two.name)
  assert.notEqual(one.checkpoint.flight.config.paint, two.checkpoint.flight.config.paint)
  await page.screenshot({ path: '/tmp/world-tracking.jpg' })
  await run('.tsList button:nth-child(2)')
  await run('locate-' + one.id, 1)
  await page.screenshot({ path: '/tmp/world-map.jpg' })
  await run('take-' + one.id, 1, 'tracking')
  const [returned] = await records()
  assert.ok(returned.checkpoint.flight.t > one.checkpoint.flight.t)
  assert.notEqual(returned.checkpoint.flight.x, one.checkpoint.flight.x)
  assert.deepEqual(returned.checkpoint.flight.stages, one.checkpoint.flight.stages)
  await run('close', 'map')
  await page.selectOption('#world', two.id)
  await run(1, 'visit-' + two.id)
  await page.screenshot({ path: '/tmp/world-transfer.jpg' })
  await run('fast-' + two.id, 6)
  await page.keyboard.press(']')
  await run('pause', 'warp', 'warp', 'warp', 50)
  await page.keyboard.press('[')
  assert.match(await page.locator('dialog[open]').innerText(), /Flight interrupted/)
  assert.equal((await records())[0].checkpoint.flight.node, undefined)
  await run('economy-' + two.id, 72)
  await page.screenshot({ path: '/tmp/world-flight.jpg' })
  await run('visit-' + two.id)
  await page.screenshot({ path: '/tmp/world-link.jpg' })
  const fuel = (entry) => entry.checkpoint.flight.stages.reduce((sum, s) => sum + s.fuel, 0)
  const before = (await records()).map(fuel)
  await run('give-' + two.id, 'tracking')
  const after = (await records()).map(fuel)
  assert.ok(after[1] > before[1])
  assert.ok(Math.abs(after[0] + after[1] - before[0] - before[1]) < 1e-6)
  await run('spaceCenter')
  await page.reload()
  await run('tracking')
  assert.equal(await page.locator('.tsList button').count(), 2)
  const reloaded = (await records()).map(fuel)
  assert.deepEqual(reloaded, after)
  await run('take-' + one.id, 'pause', 'max', 2, 'tracking', 'spaceCenter')
  const [burn] = await records()
  assert.equal(burn.mode, 'suspended')
  await run('tracking', '.tsList button:nth-child(2)')
  await run('take-' + two.id, 'pause', 3, 'tracking', '.tsList button:nth-child(2)')
  await run('take-' + one.id, 'tracking')
  const [back] = await records()
  assert.equal(back.checkpoint.flight.t, burn.checkpoint.flight.t)
  assert.equal(back.checkpoint.flight.throttle, 1)
  await run('close', 'revert', 'restart', 'tracking', '.tsTabs button:nth-child(2)')
  await run('revisit-' + one.id + '-0', 'tracking')
  assert.equal((await records()).length, 3)
  assert.equal((await records())[0].mode, 'retired')
  assert.deepEqual(errors, [])
  console.log(
    'Two live missions, coast propagation, map switching, reload, burn suspension and recorded launch revisited',
  )
} finally {
  await browser.close()
}

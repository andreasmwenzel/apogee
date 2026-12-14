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
  await page.goto(pathToFileURL('dist/Apogee.html').href)
  const run = (...steps) => page.evaluate((args) => run(...args), steps)
  const lab = () => page.evaluate(() => JSON.parse(localStorage['apogee-v1']).lab)
  await run(2)
  assert.equal(await page.locator('.emptyBay').count(), 1)
  assert.equal(await page.locator('.installed').count(), 0)
  await run('pad')
  assert.ok((await page.locator('[data-do=launch]').count()) === 0)
  await page.keyboard.press('Space')
  await run('fit-pod-scout', 'category-upper', 'fit-upper-wisp')
  await page.reload()
  await run('build')
  assert.equal(await page.locator('.stackParts > div').count(), 2)
  await run(
    'category-engine',
    'fit-engine-kite',
    'category-tank',
    'fit-tank-t-6',
    'category-fins',
    'fit-fins-swept',
    'category-tank',
  )
  await run('discard-2')
  assert.equal(await page.locator('.stackParts > div').count(), 3)
  await run('undo')
  assert.equal(await page.locator('[data-do=fit-tank-t-12]').isDisabled(), true)
  assert.match(await page.locator('.testStand').innerText(), /22.1 km/)
  await run('fit-tank-t-9')
  assert.match(await page.locator('.testStand').innerText(), /40.0 km/)
  await run('undo', 'pad')
  await page.setViewportSize({ width: 390, height: 844 })
  // Native hit testing on touch-size layouts catches overlays intercepting taps.
  await page.locator('[data-do=fieldTrip]').click({ timeout: 3000, force: true })
  await run(1)
  await page.keyboard.down('d')
  await run(15)
  await page.keyboard.up('d')
  await page.keyboard.press('e')
  await run(1)
  assert.deepEqual((await lab()).earned, ['basalt'])
  await run('endSurvey')
  await page.setViewportSize({ width: 1360, height: 800 })
  await run('fieldTrip', 1)
  assert.match(await page.locator('.surfaceLog').innerText(), /1 \/ 5 sites/)
  await run('endSurvey', 'flightPlan', 'rehearse')
  assert.match(await page.locator('.planGrid').innerText(), /Apogee/)
  await run('acceptPlan', 'launch', 12, 'warp', 'warp', 'warp', 6, 'stage', 12)
  assert.equal((await lab()).balance, 15)
  await run('entry', 220, 'eva', 3, 'eva', 'recover')
  assert.equal((await lab()).balance, 25)
  await run('researchAfterFlight', 'unlock', 'close', 'build', 'category-tank')
  assert.equal((await lab()).level, 2)
  await run(
    'fit-tank-t-12',
    'category-utility',
    'fit-utility-survey-camera',
    'pad',
    'launch',
    12,
    'warp',
    'warp',
    'warp',
    12,
    'stage',
    20,
  )
  assert.ok((await lab()).earned.includes('space'))
  await run('program', 'unlock', 'close', 'tracking', 'spaceCenter')
  await page.reload()
  assert.equal((await lab()).level, 3)
  await run('program', 'sandbox', 'close')
  assert.equal(await page.locator('.emptyBay').count(), 1)
  await run('program', 'career', 'close', 'category-tank')
  assert.ok(await page.locator('[data-do=fit-tank-t-12].installed').count())
  await run(
    'fit-tank-t-24',
    'category-engine',
    'fit-engine-kestrel',
    'category-upper',
    'fit-upper-vela',
    'category-boost',
    'fit-boost-spark-8',
    'category-utility',
    'fit-utility-relay-dish',
    'pad',
    'flightPlan',
    'pilot-assist',
    'acceptPlan',
    'launch',
    12,
    'warp',
    'warp',
    'warp',
    55,
  )
  assert.ok((await lab()).earned.includes('relay'))
  await run('program', 'unlock', 'close')
  assert.equal((await lab()).level, 4)
  await run(
    'tracking',
    'spaceCenter',
    'build',
    'category-tank',
    'fit-tank-t-64',
    'category-engine',
    'fit-engine-vector',
    'category-upper',
    'fit-upper-meridian',
    'category-boost',
    'fit-boost-twin-18',
    'pad',
    'launch',
    12,
    'warp',
    'warp',
    'warp',
    34,
    'moons',
    'transfer',
    'depart',
    85,
    'pad',
    1,
  )
  assert.ok((await lab()).earned.includes('selene'))
  assert.equal((await lab()).balance, 40)
  await run(
    'program',
    'unlock',
    'close',
    'land',
    86,
    'eva',
    'sample',
    1,
    'eva',
    'relaunch',
    'warp',
    32,
    'return',
    120,
    'warp',
    84,
  )
  assert.ok((await lab()).earned.includes('return'))
  await run(
    'recover',
    'researchAfterFlight',
    'unlock',
    'close',
    'flightPlan',
    'height-1.5',
    'acceptPlan',
    'launch',
    12,
    'warp',
    'warp',
    'warp',
    68,
    'map',
  )
  await page.selectOption('#world', '3')
  await run(4, 'transfer', 'departPlanet', 168, 'pad', 1)
  assert.ok((await lab()).earned.includes('planet'))
  await run('program', 'unlock', 'close')
  assert.equal((await lab()).level, 7)
  assert.deepEqual(errors, [])
  console.log('Career complete from Terra fieldwork through orbital assembly, lunar sample return and Ares')
} finally {
  await browser.close()
}

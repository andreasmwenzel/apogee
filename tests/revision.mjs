import { assemble } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    offline: true,
    reducedMotion: 'no-preference',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    let now,
      frames = []
    window.requestAnimationFrame = (cb) => frames.push(cb)
    window.play = (...actions) => {
      for (const a of actions) {
        if (typeof a === 'string') {
          const b = document.querySelector('[data-do="' + a + '"]')
          if (!b || b.disabled) throw Error(a)
          b.click()
        } else {
          now ??= performance.now()
          now += a
          const q = frames
          frames = []
          q.forEach((cb) => cb(now))
        }
      }
    }
  })
  await page.goto(pathToFileURL(process.argv[2] || 'dist/Apogee.html').href + '?mode=sandbox')
  await assemble(page)
  const play = (...args) => page.evaluate((args) => play(...args), args)
  const shot = (name) => page.screenshot({ path: '/tmp/day-' + name + '.jpg', quality: 92 })
  await play(0, 'build', 100)
  await shot('build')
  await play('flightPlan', 'storeDesign', 'ignite-1', 'rehearse', 100)
  assert.match(await page.locator('#flightPlan').innerText(), /below liftoff/)
  await play('recall-0', 'height-1.5', 'rehearse', 100)
  await shot('plan')
  assert.match(await page.locator('#flightPlan').innerText(), /Orbit established/)
  await play(
    'pilot-manual',
    'acceptPlan',
    'out',
    100,
    'launch',
    ...Array(12).fill(250),
    ...Array(8).fill(250),
    'cut',
  )
  assert.equal(await page.locator('.flightZoom .zoom').textContent(), '0.74×', 'ignition preserves zoom')
  for (let i = 0; i < 25; i++) {
    await play(250)
    if (await page.locator('.breaking').count()) break
  }
  await play(250)
  await shot('burst')
  await play(250, 250, 250)
  await shot('burst2')
  await play(...Array(9).fill(250))
  await shot('results')
  console.log(errors, await page.locator('dialog').innerText())
  assert.deepEqual(errors, [])
  await play('revise', 100)
  assert.equal(await page.locator('body').getAttribute('data-view'), 'build')
  await play(
    'flightPlan',
    'pilot-assist',
    'acceptPlan',
    'launch',
    ...Array(12).fill(250),
    'warp',
    'warp',
    'warp',
    ...Array(46).fill(250),
  )
  await shot('revised')
  assert.match(await page.locator('#phase').textContent(), /In orbit/)
  assert.match(await page.locator('#alt').textContent(), /100/)
} finally {
  await browser.close()
}

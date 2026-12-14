import { assemble } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    let now,
      queue = []
    window.requestAnimationFrame = (cb) => queue.push(cb)
    window.run = (...actions) => {
      for (const a of actions) {
        if (typeof a === 'number') {
          now ??= performance.now()
          now += a
          const q = queue
          queue = []
          for (const cb of q) cb(now)
        } else document.querySelector('[data-do="' + a + '"]').click()
      }
    }
  })
  await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(page)
  const run = (...args) => page.evaluate((a) => run(...a), args)
  const shot = (name) => page.screenshot({ path: '/tmp/traffic-' + name + '.jpg', quality: 91 })
  const select = async (value) => {
    await page.selectOption('#world', value)
    await run(100)
  }
  const selected = () => page.locator('#world').inputValue()
  const locked = () => page.locator('[data-do=follow]').getAttribute('aria-pressed')
  await run(0, 'map', 'previewReset', 100)
  await shot('solar')
  await page.mouse.dblclick(748, 411)
  await run(100)
  assert.equal(await selected(), '2')
  assert.equal(await locked(), 'true')
  await shot('terra')
  // Meridian starts on a circular orbit of radius 1.22 Terra radii at 0.81 rad.
  const d = (300 * 1.22) / 2.2
  await page.mouse.click(799 + d * Math.sin(0.81), 400 - d * Math.cos(0.81))
  await run(100)
  assert.equal(await selected(), 'meridian')
  await shot('meridian')
  await select('0')
  assert.equal(await locked(), 'true')
  assert.equal(await page.locator('[data-do=site]').count(), 0)
  await select('wayfarer')
  await run(...Array(16).fill(['in', 100]).flat())
  assert.equal(await selected(), 'wayfarer')
  await select('osprey')
  await run('preview-1800', 1000)
  await shot('ship')
  const before = await page.locator('.objectData').innerText()
  await page.keyboard.press('ArrowDown')
  await page.mouse.move(536, 185)
  await page.mouse.wheel(0, -110)
  await run(400, 400, 100)
  assert.notEqual(await page.locator('.objectData').innerText(), before)
  await page.mouse.click(799, 400)
  await run(100)
  assert.equal(await selected(), 'osprey')
  await page.keyboard.press('Shift+ArrowRight')
  await run(100)
  assert.equal(await locked(), 'false')
  await run('follow', 100)
  assert.equal(await locked(), 'true')
  await select('cairn')
  await shot('cairn')
  await run('traffic', 100)
  assert.equal(await selected(), '6')
  await run('traffic', 100, 'pad', 'launch', ...Array(12).fill(250), 'map', 100)
  await select('swift')
  await page.keyboard.press('Backspace')
  await run(100, 100)
  assert.equal(await selected(), 'active')
  await shot('active')
  await page.setViewportSize({ width: 390, height: 844 })
  await select('meridian')
  await shot('mobile')
  assert.deepEqual(errors, [])
  console.log(
    'Focus, marker picking, warped traffic, release, return to active flight and mobile rendering passed',
  )
} finally {
  await browser.close()
}

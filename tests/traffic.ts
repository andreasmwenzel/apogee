import { launchChrome } from './browser-helpers.ts'
import { openFlightView } from './vehicle.ts'
import assert from 'node:assert/strict'

const browser = await launchChrome('webgl')
try {
  const { page, errors, play: run } = await openFlightView(browser, 'reduce')
  const shot = (name: string) => page.screenshot({ path: '/tmp/traffic-' + name + '.jpg', quality: 91 })
  const select = async (value: string) => {
    await page.selectOption('#world', value)
    await run(100)
  }
  const selected = () => page.locator('#world').inputValue()
  const locked = () => page.locator('[data-do=follow]').getAttribute('aria-pressed')
  await run(0, 'map', 100)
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
  await run(...Array.from({ length: 16 }, () => ['in', 100]).flat())
  assert.equal(await selected(), 'wayfarer')
  await select('osprey')
  // The system clock turns at 1000× before launch.
  await run('warpUp', 'warpUp', 'warpUp', 'warpUp', 'warpUp', 1000)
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
  await run('traffic', 100, 'pad', 'stage', 'map', 100)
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

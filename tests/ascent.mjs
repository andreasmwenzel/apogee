import { assemble } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 658, height: 698 }, offline: true, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.addInitScript(() => {
    let callbacks = [],
      now
    window.requestAnimationFrame = (fn) => callbacks.push(fn)
    window.advance = (frames) => {
      now ??= performance.now()
      while (frames--) {
        now += 250
        const pending = callbacks
        callbacks = []
        pending.forEach((cb) => cb(now))
      }
    }
  })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  await p.evaluate(() => {
    for (const action of ['flightPlan', 'pilot-assist', 'acceptPlan', 'launch'])
      document.querySelector('[data-do="' + action + '"]').click()
    advance(12)
    for (let i = 0; i < 3; i++) document.querySelector('[data-do=warp]').click()
  })
  // Use the oblique view where the mirrored cloud deck was visible through space.
  await p.mouse.move(410, 340)
  await p.mouse.down()
  await p.mouse.move(245, 343)
  await p.mouse.up()
  let previous = 0
  for (const frame of [7, 10, 14, 21, 26, 34]) {
    const state = await p.evaluate((n) => {
      advance(n)
      return ['clock', 'phase', 'alt', 'tip', 'percent', 'pitch'].map(
        (id) => document.getElementById(id)?.textContent,
      )
    }, frame - previous)
    previous = frame
    console.log(...state)
    const shot = await p.screenshot({ path: '/tmp/ascent-' + frame + '.jpg', quality: 91 })
    if (frame === 10) assert.match(state[3], /Turning east/)
    if (frame === 26) assert.match(state[3], /raise periapsis/)
    if (frame === 34) assert.equal(state[1], 'Terra / In orbit')
    if (frame === 14) {
      assert.ok(await p.locator('#tip').isVisible(), 'assist explanation is hidden')
      assert.match(state[3], /Burn in ~[0-9]+ s/)
      assert.equal(state[4], '0%')
      // Above the limb at 38 km the sky should be dark, without a second
      // painted landscape. Compare broad patches away from the ship and HUD.
      const [sky, planet] = await p.evaluate(async (data) => {
        const image = new Image()
        image.src = 'data:image/jpeg;base64,' + data
        await image.decode()
        const g = document.createElement('canvas').getContext('2d')
        function green(y) {
          g.drawImage(image, 30, y, 170, 60, 0, 0, 170, 60)
          const pixels = g.getImageData(0, 0, 170, 60).data
          let sum = 0
          for (let i = 1; i < pixels.length; i += 4) sum += pixels[i]
          return sum / (170 * 60)
        }
        return [green(300), green(500)]
      }, shot.toString('base64'))
      assert.ok(sky < 20 && planet > 60, 'unexpected sky and surface brightness ' + sky + ' / ' + planet)
    }
  }
  // Pause at orbital insertion and check that a one-finger orbit still
  // works with the small-screen flight controls around the map.
  await p.evaluate(() => {
    document.querySelector('[data-do=pause]').click()
    document.querySelector('[data-do=map]').click()
    advance(1)
  })
  const before = await p.screenshot({ clip: { x: 276, y: 255, width: 108, height: 105 } })
  const touch = await p.context().newCDPSession(p)
  for (const [type, touchPoints] of [
    ['touchStart', [{ x: 300, y: 330 }]],
    ['touchMove', [{ x: 478, y: 400 }]],
    ['touchEnd', []],
  ]) {
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  await p.evaluate(() => advance(1))
  const after = await p.screenshot({ clip: { x: 276, y: 255, width: 108, height: 105 } })
  assert.ok(!before.equals(after), 'one-finger drag rotates the globe during flight')
  await p.screenshot({ path: '/tmp/map-flight.jpg', quality: 90 })
  const click = (a) =>
    p.evaluate((a) => {
      const b = document.querySelector('[data-do="' + a + '"]')
      if (!b || b.disabled) throw Error('Missing or disabled: ' + a)
      b.click()
      advance(1)
    }, a)
  await click('north')
  await click('maneuver')
  await click('atAp')
  await click('circularize')
  await p.screenshot({ path: '/tmp/plan-mobile.jpg', quality: 93 })
  assert.ok(
    await p.locator('.planner').evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
    'mobile planner fits',
  )
  await click('removeNode')
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.evaluate(() => {
    window.dispatchEvent(new Event('resize'))
    advance(2)
  })
  // The orbital track at this scale is about 228px from the centre.
  const eta = () => p.locator('#eta').textContent({ timeout: 2500 })
  await p.mouse.click(1027, 400)
  await p.evaluate(() => advance(1))
  const first = await eta()
  await p.mouse.move(1027, 400)
  await p.mouse.down()
  await p.mouse.move(799, 172, { steps: 10 })
  await p.mouse.up()
  await p.evaluate(() => advance(1))
  assert.notEqual(first, await eta(), 'dragging the node changes the time')
  const input = async (axis, v) =>
    p.evaluate(
      ([axis, v]) => {
        const box = document.getElementById('dv-' + axis)
        box.value = String(v)
        box.dispatchEvent(new Event('input', { bubbles: true }))
        box.blur()
        advance(1)
      },
      [axis, v],
    )
  await input('prograde', 99999)
  assert.ok(await p.locator('[data-do=execute]').isDisabled())
  await input('prograde', 100)
  await input('normal', 120)
  await p.locator('#dv-radial').focus()
  await p.keyboard.type('-50')
  await p.keyboard.press('Enter')
  await p.evaluate(() => advance(1))
  assert.equal(await p.locator('#dv-radial').inputValue(), '-50')
  await click('fitNode')
  await p.evaluate(() => advance(2))
  const predicted = await p
    .locator('#prediction div')
    .evaluateAll((els) => els.map((el) => el.textContent.slice(el.firstChild.textContent.length)))
  console.log('Projected', predicted)
  await p.screenshot({ path: '/tmp/plan.jpg', quality: 93 })
  await click('execute')
  await click('disarm')
  assert.ok(await p.locator('[data-do=execute]').isEnabled())
  await click('execute')
  await p.evaluate(() => advance(24))
  const actual = await p.locator('#orbital').textContent()
  console.log('Actual', actual)
  for (const v of predicted) assert.ok(actual.includes(v), v)
  assert.equal(await p.locator('.planner').count(), 0)
  assert.equal(await p.locator('[data-do=warp]').textContent(), '1× ')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

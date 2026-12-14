import { assemble } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1100, height: 800 }, offline: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.addInitScript(() => {
    let callbacks = [],
      now
    window.requestAnimationFrame = (fn) => callbacks.push(fn)
    window.advance = (n, ms = 250) => {
      now ??= performance.now()
      for (let i = 0; i < n; i++) {
        now += ms
        const list = callbacks
        callbacks = []
        list.forEach((cb) => cb(now))
      }
    }
    localStorage.setItem('apogee-v1', JSON.stringify({ auto: false, rotation: false }))
  })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  const readings = await p.evaluate(() => {
    const press = (a) => document.querySelector('[data-do=' + a + ']').click()
    press('launch')
    advance(12)
    for (let i = 0; i < 3; i++) press('warp')
    advance(3)
    advance(1, 101)

    return document.querySelector('.instruments').innerText
  })
  assert.match(readings, /1.9 km/)
  assert.match(readings, /186 m\/s/)
  // Freeze mission time and turn the camera from a side view to almost
  // straight down. Sample two patches on opposite sides of the vehicle.
  for (const y of [210, 402]) {
    await p.evaluate(() => {
      document.querySelector('[data-do=resetZoom]').click()
      advance(1, 0)
    })
    await p.mouse.move(530, 300)
    await p.mouse.down()
    await p.mouse.move(190, 300 + y)
    await p.mouse.up()
    await p.evaluate(() => advance(1, 0))
    assert.equal(await p.locator('.instruments').innerText(), readings)
    const shot = await p.screenshot({ clip: { x: 420, y: 215, width: 260, height: 290 } })
    const stats = await p.evaluate(async (data) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const g = document.createElement('canvas').getContext('2d')
      g.canvas.width = 260
      g.canvas.height = 290
      g.drawImage(img, 0, 0)
      const p = g.getImageData(0, 0, 260, 290).data
      let dx = 0,
        dy = 0
      for (let i = 0; i < p.length - 260 * 4 * 4; i += 4) {
        const x = (i / 4) % 260
        if ((x > 68 && x < 192) || x > 255) continue
        for (let c = 0; c < 3; c++) {
          dx += Math.abs(p[i + c] - p[i + c + 16])
          dy += Math.abs(p[i + c] - p[i + c + 260 * 16])
        }
      }
      return { dx, dy, ratio: dx / dy }
    }, shot.toString('base64'))
    assert.ok(
      stats.dy > 200000 && stats.ratio < 2,
      'Expected ground detail in both axes, got ' + JSON.stringify(stats),
    )
  }
  assert.match(readings, /Suborbital/)
  assert.deepEqual(errors, [])
  console.log('Manual ascent and downward camera views passed at 1.9 km and 186 m/s')
} finally {
  await browser.close()
}

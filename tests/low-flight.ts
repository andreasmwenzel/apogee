import { installFlightDriver } from './flight-driver.ts'
import { assemble } from './vehicle.ts'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1100, height: 800 }, offline: true })
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const run = await installFlightDriver(p, { timing: 'milliseconds', first: true })
  await p.addInitScript(() => {
    localStorage.setItem('apogee-v1', JSON.stringify({ auto: false, rotation: false }))
  })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  await run('launch', ...Array<number>(12).fill(250), 'warp', 'warp', 'warp', 250, 250, 250, 101)
  const readings = await p.locator('.instruments').innerText()
  assert.match(readings, /1.9 km/)
  assert.match(readings, /186 m\/s/)
  // Freeze mission time and turn the camera from a side view to almost
  // straight down. Sample two patches on opposite sides of the vehicle.
  for (const y of [210, 402]) {
    await run('resetZoom', 0)
    await p.mouse.move(530, 300)
    await p.mouse.down()
    await p.mouse.move(190, 300 + y)
    await p.mouse.up()
    await run(0)
    assert.equal(await p.locator('.instruments').innerText(), readings)
    const shot = await p.screenshot({ clip: { x: 420, y: 215, width: 260, height: 290 } })
    const stats = await p.evaluate(async (data) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const g = document.createElement('canvas').getContext('2d')
      if (!g) throw Error('Missing 2D context')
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

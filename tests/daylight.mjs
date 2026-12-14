import { assemble } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    offline: true,
    reducedMotion: 'reduce',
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
  async function hullBrightness() {
    const frame = await page.screenshot({ clip: { x: 570, y: 366, width: 115, height: 15 } })
    return page.evaluate(async (frame) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + frame
      await image.decode()
      const g = document.createElement('canvas').getContext('2d')
      g.drawImage(image, 0, 0)
      const rgb = g.getImageData(0, 0, image.width, image.height).data
      let total = 0
      for (let i = 1; i < rgb.length; i += 4) total += rgb[i]
      return (total * 4) / rgb.length
    }, frame.toString('base64'))
  }
  await play(0)
  await shot('pad')
  await play('map', 100, 'surface', 100, 100)
  await shot('terra')
  const sample = () =>
    page.evaluate(() => {
      const c = document.querySelector('#scene'),
        g = c.getContext('2d')
      const x = (c.width + 318) / 2,
        y = c.height / 2
      const disk = g.getImageData(x - 100, y - 100, 200, 200).data
      let lit = 0,
        dark = 0,
        count = 0,
        delta = 0
      for (let i = 0; i < disk.length; i += 4) {
        const dx = ((i / 4) % 200) - 100,
          dy = Math.floor(i / 800) - 100
        if (Math.hypot(dx, dy) > 96) continue
        const value = 0.2126 * disk[i] + 0.7152 * disk[i + 1] + 0.0722 * disk[i + 2]
        if (window.base) delta += Math.abs(disk[i + 1] - window.base[i + 1])
        const dot = dx * 0.978 - dy * 0.211
        if (dot > 48) {
          lit += value
          count++
        }
        if (dot < -48) dark += value
      }
      window.base = disk
      return { lit: lit / count, dark: dark / count, delta: delta / 28900 }
    })
  const first = await sample()
  await play(900000)
  const later = await sample()
  console.log({ first, later, errors })
  assert.deepEqual(errors, [])
  assert.ok(first.lit > first.dark * 2.5, 'The hemisphere facing Sol must receive more light')
  assert.ok(later.delta > 3, 'the surface of Terra stayed fixed under the orbit plane')
  await play('previewPause', 1000)
  assert.equal((await sample()).delta, 0)
  await play('preview-1800', 1000)
  assert.ok((await sample()).delta > 3)
  await play('pad', 100, 'conditions', 'epoch-night', 100)
  await shot('night')
  await play('epoch-noon', 100)
  await shot('noon')
  await play('epoch-dawn', 100)
  await shot('morning')
  await play(
    'conditions',
    'flightPlan',
    'pilot-assist',
    'acceptPlan',
    'launch',
    ...Array(12).fill(250),
    'warp',
    'warp',
    'warp',
    ...Array(34).fill(250),
  )
  await shot('orbit')
  const sunlit = await hullBrightness()
  await play('lighting', 100)
  await shot('forecast')
  assert.ok(await page.locator('.orbitSegments .night').count())
  await play('faceSun', 100)
  await shot('face')
  await play('resetZoom', 100, 'map', 100)
  await shot('track')
  await play('ground', 100)
  await shot('ground')
  await play('north', 100)
  await play('warp', 'warp', 'warp', 'warp', 'warp')
  let eclipsed = false
  for (let i = 0; i < 16; i++) {
    await play(200)
    if (await page.locator('.sunStatus.shadow').count()) {
      eclipsed = true
      break
    }
  }
  assert.ok(eclipsed)
  await play('pause', 'pad', 100)
  await shot('shadow')
  const dark = await hullBrightness()
  console.log({ sunlit, dark })
  assert.ok(sunlit > 2 * dark, 'direct light must disappear from the hull during eclipse')
  await play('map', 100)
  await shot('darkmap')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

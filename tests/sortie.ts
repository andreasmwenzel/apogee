import { installFlightDriver, flightClock } from './flight-driver.ts'
import { assemble } from './vehicle.ts'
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
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const play = await installFlightDriver(page, { timing: 'milliseconds', first: true })
  await page.goto(pathToFileURL(process.argv[2] || 'dist/Apogee.html').href + '?mode=sandbox')
  await assemble(page)
  const shot = (name: string) => page.screenshot({ path: '/tmp/day-' + name + '.jpg', quality: 92 })
  await play(0, 'settings', 'debug', 100)
  assert.equal(await page.locator('.debugPanel:visible').count(), 1)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.debugPanel').count(), 0)
  await play('map', 100, 'previewReset', 'inspector', 100)
  assert.ok(await page.locator('#world').isHidden())
  // Use the actual browser wheel handler at the projected position of Terra.
  // At solar scale its radius is less than 0.01 CSS pixels.
  const clock = await flightClock(page)
  const zoomAt = async (x: number, y: number, n: number) => {
    return clock.evaluate(
      (advance, [x, y, n]) => {
        const canvas = document.querySelector('#scene')
        if (!(canvas instanceof HTMLCanvasElement)) throw Error('Missing scene canvas')
        const g = canvas.getContext('2d')
        if (!g) throw Error('Missing 2D context')
        const coverage: number[] = []
        const base = g.getImageData(x - 60, y - 60, 120, 120).data
        for (let i = 0; i < n; i++) {
          canvas.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: -260 }))
          advance(1, 100)
          const block = g.getImageData(x - 60, y - 60, 120, 120).data
          let count = 0
          for (let j = 0; j < block.length; j += 4)
            if (
              Math.abs(block[j] - base[j]) +
                Math.abs(block[j + 1] - base[j + 1]) +
                Math.abs(block[j + 2] - base[j + 2]) >
              26
            )
              count++
          coverage.push(count)
        }
        return coverage
      },
      [x, y, n],
    )
  }
  const coverage = await zoomAt(748, 411, 22)
  console.log('Terra wheel coverage', coverage)
  await shot('deep')
  assert.ok(
    coverage.slice(-5).every((n) => n > 7800),
    'Lost Terra during wheel zoom',
  )
  await play('near', 100, 'inspector', 100)
  const moon = await zoomAt(860, 361, 11)
  console.log('Selene wheel coverage', moon)
  await shot('deepmoon')
  assert.equal(await page.locator('#world').inputValue(), '6')
  assert.ok(
    moon.slice(-3).every((n) => n > 7800),
    'Lost Selene during wheel zoom',
  )
  await page.selectOption('#world', '2')
  await play(100, 'near', 100)
  await shot('near')
  await play('orientSol', 100)
  await shot('sunmap')
  const sun = await page.evaluate(() => {
    const canvas = document.querySelector('#scene')
    if (!(canvas instanceof HTMLCanvasElement)) throw Error('Missing scene canvas')
    const g = canvas.getContext('2d')
    if (!g) throw Error('Missing scene canvas or 2D context')
    const block = g.getImageData(390, 180, 80, 100).data
    let area = 0
    for (let i = 0; i < block.length; i += 4)
      if (block[i] > 220 && block[i + 1] > 155 && block[i + 2] < 230) area++
    return area
  })
  await play(
    'pad',
    100,
    'flightPlan',
    'pilot-assist',
    'acceptPlan',
    'launch',
    ...Array<number>(12).fill(250),
    'warp',
    'warp',
    'warp',
    ...Array<number>(4).fill(250),
  )
  await shot('climb')
  // In the original climb the orange cloud tower occupied this clear sky patch.
  const frame = await page.screenshot({ clip: { x: 470, y: 160, width: 80, height: 100 } })
  const warm = await page.evaluate(async (data) => {
    const im = new Image()
    im.src = 'data:image/png;base64,' + data
    await im.decode()
    const g = document.createElement('canvas').getContext('2d')
    if (!g) throw Error('Missing 2D context')
    g.drawImage(im, 0, 0)
    const rgb = g.getImageData(0, 0, 80, 100).data
    let count = 0
    for (let i = 0; i < rgb.length; i += 4) if (rgb[i] > rgb[i + 2] + 12) count++
    return count
  }, frame.toString('base64'))
  const hud = await page.evaluate(() => {
    const header = document.querySelector('header')
    const alt = document.querySelector('#alt')
    if (!header || !alt) throw Error('Missing flight instruments')
    return {
      panels:
        [...document.querySelectorAll('#hud .panel, #hud .group')].reduce((a, b) => {
          if (!(b instanceof HTMLElement)) throw Error('Expected an HTML panel')
          return a + b.offsetWidth * b.offsetHeight
        }, 0) /
        (innerHeight * innerWidth),
      header: header.offsetHeight,
      alt: alt.textContent,
    }
  })
  await page.keyboard.press('F3')
  assert.match(await page.locator('.debugPanel').innerText(), /Dynamic q/)
  await shot('debug')
  await page.keyboard.press('F3')
  await page.keyboard.press('h')
  assert.ok(await page.locator('#hud').isHidden())
  await page.keyboard.press('h')
  assert.ok(await page.locator('#hud').isVisible())
  console.log({ warm, sun, ...hud, errors })
  assert.deepEqual(errors, [])
  assert.ok(warm < 100, 'cloud tower above ceiling')
  assert.ok(sun > 60, 'Sol missing in local map')
  assert.ok(hud.panels < 0.115, 'instrument panels cover too much of the view')
} finally {
  await browser.close()
}

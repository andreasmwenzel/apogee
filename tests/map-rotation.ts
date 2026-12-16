import { assemble } from './vehicle.ts'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const software = process.argv.includes('--software')
const browser = await chromium.launch({
  channel: 'chrome',
  args: [software ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
    offline: true,
  })
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  const click = (a: string) =>
    p
      .locator('[data-do="' + a + '"]:visible')
      .first()
      .click()
  const shot = async (name: string) => {
    await p.waitForTimeout(180)
    await p.screenshot({ path: '/tmp/map-' + name + '.jpg', quality: 90 })
    return p.screenshot({ clip: { x: 730, y: 333, width: 138, height: 134 } })
  }
  const drag = async (button: 'left' | 'right' | 'middle', dx: number, dy: number, x = 705, y = 327) => {
    await p.mouse.move(x, y)
    await p.mouse.down({ button })
    await p.mouse.move(x + dx, y + dy, { steps: 6 })
    await p.mouse.up({ button })
  }
  assert.equal(
    await p.locator('#model').evaluate((el) => {
      if (!(el instanceof HTMLCanvasElement)) throw Error('Missing model canvas')
      return !!el.getContext('webgl2')
    }),
    !software,
  )
  await click('map')
  await click('previewPause')
  await click('previewReset')
  await shot('solar')
  await drag('left', 185, 144)
  await shot('inclined')
  await p.mouse.click(779, 168)
  assert.equal(await p.locator('#world').inputValue(), '5', 'Nix must be selectable in its rotated position')
  await click('system')
  await p.waitForTimeout(180)
  await drag('middle', 64, 83, 778, 425)
  await shot('panned')
  await p.mouse.click(826, 507)
  assert.equal(await p.locator('#world').inputValue(), '2', 'Terra must follow a pan after rotation')
  await click('north')
  await click('surface')
  await p.waitForTimeout(350)
  const original = await shot('focus')
  await drag('right', 182, 151)
  const turned = await shot('turned')
  assert.ok(!original.equals(turned), 'focused globe stayed frozen after an orbit drag')
  await click('north')
  assert.ok(original.equals(await shot('north')), 'north must restore the original viewpoint')
  await drag('left', -121, -134)
  assert.ok(!original.equals(await shot('left')), 'primary drag must orbit the selected globe')
  await click('north')
  await p.keyboard.press('ArrowRight')
  assert.ok(!original.equals(await shot('keyboard')), 'arrow key must rotate the focused globe')
  await click('north')
  assert.ok(original.equals(await shot('keyboard-reset')), 'arrow key must not pan the globe')
  assert.deepEqual(errors, [])
  console.log('System and globe rotation, planet picking, pan and camera reset passed')
} finally {
  await browser.close()
}

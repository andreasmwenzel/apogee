import { assemble } from './vehicle.ts'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true, offline: true })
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
  const detail = async () => {
    await p.waitForTimeout(400)
    return p.screenshot({ clip: { x: 838, y: 180, width: 315, height: 372 } })
  }
  const drag = async (x: number, y: number) => {
    await p.mouse.move(620, 332)
    await p.mouse.down()
    await p.mouse.move(x, y, { steps: 5 })
    await p.mouse.up()
  }
  async function orbit() {
    const forward = await detail()
    await drag(900, 332)
    const side = await detail()
    assert.ok(!side.equals(forward), 'the landscape must move with the camera')
    await drag(620, 515)
    assert.ok(!(await detail()).equals(side), 'the horizon must move with elevation')
    await p.keyboard.press('0')
    assert.ok((await detail()).equals(forward), 'reset should restore the original viewpoint')
  }
  await orbit()
  await click('map')
  await click('previewPause')
  await click('previewReset')
  await p.waitForSelector('#model[hidden]', { state: 'attached' })
  // A single click now recenters the solar view on Ares. Reset for the next pick.
  await p.mouse.click(841, 323)
  assert.equal(await p.locator('#world').inputValue(), '3')
  assert.equal(await p.locator('[data-do=follow]').getAttribute('aria-pressed'), 'true')
  await p.waitForTimeout(500)
  await click('system')
  await p.waitForTimeout(550)
  await p.mouse.click(748, 411)
  assert.equal(await p.locator('#world').inputValue(), '2')
  await p.mouse.click(748, 411)
  await p.waitForTimeout(1300)
  const touch = await p.context().newCDPSession(p)
  const fingers = (type: 'touchStart' | 'touchMove' | 'touchEnd', xy: [number, number][]) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: xy.map(([x, y], id) => ({ x, y, id })) })
  await fingers('touchStart', [
    [719, 400],
    [879, 400],
  ])
  await fingers('touchMove', [
    [679, 400],
    [919, 400],
  ])
  await fingers('touchEnd', [])
  assert.equal(
    await p.locator('[data-do=follow]').getAttribute('aria-pressed'),
    'true',
    'pinch preserves lock',
  )
  await click('surface')
  await p.waitForTimeout(550)
  // Translate the midpoint by (+80,+50) while spreading from 160 to 240 px.
  await fingers('touchStart', [
    [719, 400],
    [879, 400],
  ])
  await fingers('touchMove', [
    [759, 450],
    [999, 450],
  ])
  await fingers('touchEnd', [])
  await p.waitForTimeout(180)
  assert.equal(
    await p.locator('[data-do=follow]').getAttribute('aria-pressed'),
    'false',
    'two-finger pan releases lock',
  )
  await p.mouse.click(879, 450)
  await p.mouse.click(879, 450)
  await p.waitForTimeout(650)
  const centerIsTerra = await p.evaluate(() => {
    const scene = document.querySelector('#scene')
    if (!(scene instanceof HTMLCanvasElement)) throw Error('Missing scene canvas')
    const g = scene.getContext('2d')
    if (!g) throw Error('Missing scene canvas or 2D context')
    const [r, gc, b] = g.getImageData(865, 389, 1, 1).data
    return Math.max(r, gc, b) > 90
  })
  assert.ok(centerIsTerra, 'double clicking Terra after a pinch must refocus its globe')
  await click('inspect-7')
  await click('site')
  await orbit()
  assert.deepEqual(errors, [])
  console.log(
    'Camera rotation and reset passed on Terra and Ember. Map selection, focus, two-finger pan and pinch passed.',
  )
} finally {
  await browser.close()
}

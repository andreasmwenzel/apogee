import { profile } from './saved-profile.ts'
import { bounds } from './browser-helpers.ts'
import { assemble } from './vehicle.ts'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 800 }, offline: true })
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  const btn = (a: string) => p.locator('[data-do="' + a + '"]:visible').first()
  const click = (a: string) => btn(a).click({ timeout: 12000 })
  const saved = async () => (await profile(p)).config
  await click('build')
  await click('category-utility')
  const drag = async (id: string, x: number, y: number) => {
    const box = await bounds(btn(id))
    await p.mouse.move(box.x + 30, box.y + 15)
    await p.mouse.down()
    await p.mouse.move(x, y, { steps: 7 })
    await p.waitForTimeout(90)
    await p.mouse.up()
  }
  await drag('fit-utility-solar-wing', 721, 489)
  const config = await saved()
  assert.equal(config.mounts.length, 1)
  assert.ok(config.mounts[0].at < 0.5)
  await click('undo')
  assert.equal((await saved()).mounts.length, 0)
  await click('redo')
  assert.equal((await saved()).mounts.length, 1)
  await drag('fit-utility-science-bay', 902, 255)
  assert.equal((await saved()).mounts.length, 1, 'loose equipment stays off the ship')
  const loose = async () => (await profile(p)).loose
  assert.equal((await loose())[0].node.slot, 'utility')
  await p.mouse.move(902, 255)
  await p.mouse.down()
  await p.mouse.move(170, 300, { steps: 4 })
  await p.mouse.up()
  assert.deepEqual(await loose(), [], 'return loose parts to the catalog')
  await click('category-engine')
  await drag('fit-engine-titan', 709, 637)
  assert.equal((await saved()).engine, 2)
  await click('remove-0')
  assert.equal((await saved()).mounts.length, 0)
  await p.fill('#search', 'Halo')
  await click('fit-upper-halo')
  assert.equal((await saved()).upper, 6)
  await click('map')
  const pixels = () =>
    p.locator('#scene').evaluate((el) => {
      if (!(el instanceof HTMLCanvasElement)) throw Error('Missing scene canvas')
      return el.toDataURL('image/jpeg', 0.1).slice(-30000)
    })
  await p.waitForTimeout(300)
  const before = await pixels()
  await p.mouse.move(840, 430)
  await p.mouse.wheel(0, -450)
  await p.waitForTimeout(700)
  const after = await pixels()
  assert.notEqual(before, after)
  await p.mouse.down()
  await p.mouse.move(518, 501, { steps: 9 })
  await p.mouse.up()
  await p.waitForTimeout(200)
  assert.notEqual(after, await pixels())
  await click('near')
  await p.waitForTimeout(950)
  await p.mouse.down({ button: 'right' })
  await p.mouse.move(820, 614, { steps: 4 })
  await p.mouse.up({ button: 'right' })
  await p.waitForTimeout(200)
  await click('north')
  await click('system')
  assert.deepEqual(errors, [])
  console.log('3D mount placement, loose parts, undo, redo, search and map gestures passed')
} finally {
  await browser.close()
}

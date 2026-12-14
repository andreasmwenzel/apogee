import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  args: [process.argv.includes('--gl') ? '--enable-unsafe-swiftshader' : '--disable-webgl'],
})
try {
  const mobile = process.argv.includes('--mobile')
  const p = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 810 },
    hasTouch: mobile,
  })
  const session = await p.context().newCDPSession(p)
  const touch = (type, x, y) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.setDefaultTimeout(6000)
  await p.goto(pathToFileURL('dist/Apogee.html').href)
  const config = () => p.evaluate(() => JSON.parse(localStorage['apogee-v1']).config)
  const button = (a) => p.locator('[data-do="' + a + '"]:visible').first()
  const click = (a) => button(a).click()
  async function drag(slot, id, node, shot) {
    await click('category-' + slot)
    const item = button('fit-' + slot + '-' + id)
    await item.scrollIntoViewIfNeeded()
    const start = await (mobile ? item.locator('.grip') : item).boundingBox()
    if (mobile) {
      await touch('touchStart', start.x + start.width / 2, start.y + start.height / 2)
      await touch('touchMove', 195, 220)
    } else {
      await p.mouse.move(start.x + 16, start.y + 15)
      await p.mouse.down()
      await p.mouse.move(401, 319, { steps: 3 })
    }
    const point = await p
      .locator('[data-node="' + node + '"]')
      .first()
      .boundingBox()
    if (mobile) await touch('touchMove', point.x + point.width / 2, point.y + point.height / 2)
    else await p.mouse.move(point.x + point.width / 2, point.y + point.height / 2, { steps: 4 })
    if (shot) await p.screenshot({ path: '/tmp/free-' + shot + '.jpg' })
    if (mobile) await touch('touchEnd')
    else await p.mouse.up()
    await p.waitForTimeout(220)
  }
  await drag('pod', 'scout', 'Start stack')
  await drag('tank', 't-6', 'Attach below')
  await drag('engine', 'kite', 'Attach below')
  assert.equal((await config()).nodes.length, 3)
  if (mobile) {
    assert.deepEqual(errors, [])
    console.log('Touch assembly passed')
  } else {
    assert.equal(await p.locator('.stageRow').count(), 1)
    await drag('tank', 't-9', 'Insert', 'insert')
    assert.equal((await config()).nodes.length, 4)
    await drag('tank', 't-6', 'Side tanks', 'pair')
    assert.equal(await p.locator('.stageRow').count(), 0)
    await drag('engine', 'kite', 'Side engines')
    assert.equal(await p.locator('.stageRow').count(), 2)
    await p.screenshot({ path: '/tmp/free-branches.jpg' })
    await click('undo')
    await click('undo')
    await drag('tank', 't-6', 'Attach below')
    await drag('engine', 'kite', 'Attach below')
    assert.equal(await p.locator('.stageRow').count(), 2)
    await drag('upper', 'wisp', 'Insert')
    assert.equal(await p.locator('.stageRow').count(), 3)
    await p.screenshot({ path: '/tmp/free-full.jpg' })
    const before = await config()
    await p.reload()
    assert.deepEqual(await config(), before)
    await click('build')
    await p.waitForTimeout(300)
    const row = await p.locator('[data-source="2"]').boundingBox()
    await p.mouse.move(row.x + 25, row.y + 12)
    await p.mouse.down()
    await p.mouse.move(220, 300, { steps: 5 })
    await p.mouse.up()
    assert.equal((await config()).nodes.length, before.nodes.length - 1)
    await click('undo')
    assert.deepEqual(await config(), before)
    await drag('tank', 't-6', 'Side tanks')
    await drag('engine', 'kite', 'Side engines')
    await click('pad')
    await click('launch')
    await p.waitForSelector('#clock', { timeout: 16000 })
    assert.equal(await p.locator('.stageRow').count(), 4)
    await click('stage')
    await p.waitForFunction(() => document.querySelectorAll('.stageRow').length === 3)
    assert.deepEqual(errors, [])
    console.log(
      'Drag, snap, paired side engines, serial stages, removal, persistence and undo, launch and separation passed',
    )
  }
} finally {
  await browser.close()
}

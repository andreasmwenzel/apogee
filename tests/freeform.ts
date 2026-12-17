import { profile, savedStack } from './saved-profile.ts'
import { bounds, singleTouch, launchChrome, collectErrors } from './browser-helpers.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await launchChrome(process.argv.includes('--gl') ? 'webgl' : 'canvas')
try {
  const mobile = process.argv.includes('--mobile')
  const p = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 810 },
    hasTouch: mobile,
  })
  const session = await p.context().newCDPSession(p)
  const touch = singleTouch(session)
  const errors = collectErrors(p, 'page')
  p.setDefaultTimeout(6000)
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  const config = () => savedStack(p)
  const button = (a: string) => p.locator('[data-do="' + a + '"]:visible').first()
  const click = (a: string) => button(a).click()
  async function drag(slot: string, id: string, node: string, shot?: string) {
    await click('category-' + slot)
    const item = button('fit-' + slot + '-' + id)
    await item.scrollIntoViewIfNeeded()
    const start = await bounds(mobile ? item.locator('.grip') : item)
    if (mobile) {
      await touch('touchStart', start.x + start.width / 2, start.y + start.height / 2)
      await touch('touchMove', 195, 220)
    } else {
      await p.mouse.move(start.x + 16, start.y + 15)
      await p.mouse.down()
      await p.mouse.move(401, 319, { steps: 3 })
    }
    const point = await bounds(p.locator('[data-node="' + node + '"]').first())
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
  // Lift the tank directly from the vehicle, move it twice, and reinsert it.
  const loose = async () => (await profile(p)).loose
  const bay = await bounds(p.locator('#scene'))
  const y = bay.y + bay.height * (mobile ? 0.307 : 0.56)
  const axis = bay.width * (mobile ? 0.5 : 0.52)
  const left = mobile ? 58 : 478
  const right = mobile ? 332 : 920
  const stack = await config()
  async function grab(x: number, to: number) {
    if (mobile) {
      await touch('touchStart', x, y)
      await touch('touchMove', to, y)
    } else {
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(to, y, { steps: 3 })
    }
    await p.locator('#part-ghost').waitFor({ state: 'visible' })
  }
  async function release() {
    if (mobile) await touch('touchEnd')
    else await p.mouse.up()
    await p.waitForTimeout(180)
  }
  const joint = () => bounds(p.locator('[data-node="Attach below"]').first())
  await grab(axis, right)
  const originalJoint = await joint()
  assert.deepEqual(await config(), stack, 'lifting must not edit the saved design')
  await release()
  assert.equal((await config()).tank, null)
  assert.deepEqual((await config()).nodes, [stack.nodes[0]], 'the engine moves with its tank')
  const parked = await loose()
  assert.deepEqual(parked[0].tail, [stack.nodes[2]])

  assert.deepEqual(
    parked.map((item) => item.node),
    [stack.nodes[1]],
  )
  await grab(right, left)
  await release()
  assert.ok((await loose())[0].x < parked[0].x)
  await click('undo')
  assert.deepEqual(await loose(), parked)
  await click('redo')
  await p.reload()
  await p.locator('.library').waitFor()
  await p.waitForTimeout(220)
  if (!mobile) {
    await grab(left, right)
    await p.keyboard.press('Escape')
    await release()
    assert.ok((await loose())[0].x < parked[0].x)
  }
  await grab(left, right)
  const exposed = await joint()
  assert.ok(Math.abs(exposed.y - originalJoint.y) < 1, 'the pod must stay fixed after pickup and reload')
  const tip = await bounds(p.locator('#attachmentNodes .connector'))
  const x1 = right + exposed.x + exposed.width / 2 - tip.x - tip.width / 2
  const y1 = y + exposed.y + exposed.height / 2 - tip.y - tip.height / 2
  if (mobile) await touch('touchMove', x1, y1)
  else {
    await p.mouse.move(x1, y1 + 38)
    assert.ok(await p.locator('#mount-target').isHidden(), 'nearby hardware stays free until the ends align')
    await p.mouse.move(x1, y1)
    await p.keyboard.down('Shift')
    assert.ok(await p.locator('#mount-target').isHidden())
    await p.keyboard.up('Shift')
  }
  await p.locator('#mount-target').waitFor({ state: 'visible' })
  await release()
  assert.deepEqual(await config(), stack)
  assert.deepEqual(await loose(), [])
  if (mobile) {
    assert.deepEqual(errors, [])
    console.log('Touch assembly passed')
  } else {
    assert.equal(await p.locator('.stageRow').count(), 1)
    await p.mouse.click(axis, y)
    await p.mouse.move(left, y)
    await p.locator('#part-ghost').waitFor({ state: 'visible' })
    assert.deepEqual(await config(), stack)
    await p.mouse.click(left, y)
    assert.deepEqual((await loose())[0].tail, [stack.nodes[2]])
    await click('undo')
    assert.deepEqual(await config(), stack)
    const podY = bay.y + bay.height * 0.3
    await p.mouse.click(axis, podY)
    await p.mouse.click(left, podY)
    assert.deepEqual(await config(), stack, 'moving the root keeps the vehicle intact')
    assert.deepEqual(await loose(), [])
    await p.waitForTimeout(180)
    await grab(left, right)
    await release()
    assert.deepEqual((await loose())[0].tail, [stack.nodes[2]])
    await click('undo')
    await click('undo')
    await drag('tank', 't-9', 'Insert', 'insert')
    assert.equal((await config()).nodes.length, 4)
    await drag('tank', 't-6', 'Side tanks', 'pair')
    assert.equal(await p.locator('.stageRow').count(), 0)
    await drag('engine', 'kite', 'Side engines')
    await drag('separator', 'radial-separator', 'Radial joint')
    assert.equal(await p.locator('.stageRow').count(), 2)
    await p.screenshot({ path: '/tmp/free-branches.jpg' })
    const paired = await config()
    await p.mouse.move(axis + 73, bay.y + bay.height * 0.46)
    await p.mouse.down()
    await p.mouse.move(right, y, { steps: 4 })
    await release()
    assert.deepEqual((await loose())[0].node, paired.nodes[1].sides[0])
    await click('undo')
    assert.deepEqual(await config(), paired)
    assert.deepEqual(await loose(), [])
    await click('undo')
    await click('undo')
    await click('undo')
    await drag('tank', 't-6', 'Attach below')
    await drag('engine', 'kite', 'Attach below')
    await drag('separator', 'inline-separator', 'Inline joint')
    await click('fit-separator-inline-separator')
    assert.equal(await p.locator('.stageRow').count(), 2)
    await drag('upper', 'wisp', 'Insert')
    await click('category-separator')
    await click('fit-separator-inline-separator')
    assert.equal(await p.locator('.stageRow').count(), 3)
    await p.screenshot({ path: '/tmp/free-full.jpg' })
    const before = await config()
    await p.reload()
    assert.deepEqual(await config(), before)
    assert.equal(await p.locator('body').getAttribute('data-view'), 'build')
    await p.waitForTimeout(300)
    const row = await bounds(p.locator('[data-source="2"]'))
    await p.mouse.move(row.x + 25, row.y + 12)
    await p.mouse.down()
    await p.mouse.move(220, 300, { steps: 5 })
    await p.mouse.up()
    assert.deepEqual((await config()).nodes, before.nodes.slice(0, 2))
    await click('undo')
    assert.deepEqual(await config(), before)
    await drag('tank', 't-6', 'Side tanks')
    await drag('engine', 'kite', 'Side engines')
    await drag('separator', 'radial-separator', 'Radial joint')
    await click('flightPlan')
    assert.equal(await button('feed-outer').getAttribute('aria-pressed'), 'true')
    await click('feed-closed')
    assert.equal(await button('feed-closed').getAttribute('aria-pressed'), 'true')
    await click('toWorkshop')
    await p.reload()
    await click('flightPlan')
    assert.equal(await button('feed-closed').getAttribute('aria-pressed'), 'true')
    await click('feed-outer')
    await p.screenshot({ path: '/tmp/apogee-liquid-plan.jpg' })
    await click('acceptPlan')
    await click('stage')
    await p.waitForSelector('#clock', { timeout: 16000 })
    assert.equal(await p.locator('.stageRow').count(), 4)
    assert.match(await p.locator('.feed').innerText(), /Core 100%/)
    await p.screenshot({ path: '/tmp/apogee-liquid-flight.jpg' })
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

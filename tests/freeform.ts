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
    reducedMotion: 'reduce',
  })
  const session = await p.context().newCDPSession(p)
  const touch = singleTouch(session)
  const errors = collectErrors(p, 'page')
  p.setDefaultTimeout(6000)
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  const config = () => savedStack(p)
  const button = (a: string) => p.locator('[data-do="' + a + '"]:visible').first()
  const click = (a: string) => button(a).click()
  // Family browsing changes the list without fitting any hardware.
  await click('category-tank')
  const drawer = p.locator('.library')
  const filter = drawer.getByRole('button', { name: 'Filter parts' })
  await filter.click()
  await drawer.getByRole('combobox', { name: 'Family' }).selectOption('Stratus')
  await drawer.getByRole('combobox', { name: 'Installed height' }).selectOption({ label: '5–8 m' })
  await drawer.getByText('Done', { exact: true }).click()
  assert.equal(await drawer.locator('[data-part]').count(), 3)
  await drawer.locator('.related').click()
  assert.equal(await drawer.locator('[data-part^=engine-]').count(), 4)
  assert.equal(await drawer.locator('[data-part=engine-titan]').count(), 0)
  await filter.click()
  await drawer.getByRole('combobox', { name: 'Thrust' }).selectOption({ label: 'Over 1,500 kN' })
  assert.equal(await drawer.locator('[data-part]').count(), 1)
  await drawer.getByText('Reset', { exact: true }).click()
  await p.keyboard.press('Escape')
  assert.equal(await drawer.locator('#part-filters').isVisible(), false)
  await p.fill('#search', 'Lumen')
  assert.equal(await drawer.locator('[data-part]').count(), 10)
  await click('category-pod')
  await p.locator('.emptyBay').waitFor()
  async function drag(slot: string, id: string, target: string | { x: number; y: number }, shot?: string) {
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
    const point =
      typeof target === 'string'
        ? await bounds(p.locator('[data-node="' + target + '"]').first())
        : { ...target, width: 0, height: 0 }
    const x = point.x + point.width / 2,
      y = point.y + point.height / 2
    if (mobile) await touch('touchMove', x, y)
    else await p.mouse.move(x, y, { steps: 4 })
    if (typeof target !== 'string') {
      assert.equal(await p.locator('#attachmentNodes i').count(), 0)
      assert.equal(await p.locator('#part-ghost').innerText(), 'Start stack')
    }
    if (shot) await p.screenshot({ path: '/tmp/free-' + shot + '.jpg' })
    if (mobile) await touch('touchEnd')
    else await p.mouse.up()
    await p.waitForTimeout(220)
    return { x, y }
  }
  async function inspect(index: number | string) {
    await click('inspectParts')
    const panel = p.locator('.partInspector')
    for (let n = 0; n < 10 && (await panel.getAttribute('data-part')) !== String(index); n++)
      await p.keyboard.press('g')
    assert.equal(await panel.getAttribute('data-part'), String(index))
    return bounds(p.locator('.inspectionLayer circle').first())
  }
  // Start well away from the hangar center. The pod owns the next socket,
  // even after restoring the workshop on a fresh page.
  const first = mobile ? { x: 100, y: 175 } : { x: 518, y: 290 }
  await drag('pod', 'scout', first)
  assert.equal((await config()).nodes[0].slot, 'pod')
  assert.deepEqual((await profile(p)).loose, [])
  await click('undo')
  await p.locator('.emptyBay').waitFor()
  await click('redo')
  const unfinished = await config()
  await p.locator('.buildBottom [data-do=pad]').click()
  assert.equal(await p.locator('.stageNext').textContent(), 'No propulsion')
  assert.ok(await button('stage').isDisabled())
  await p.keyboard.press('Space')
  assert.equal(await p.locator('body').getAttribute('data-view'), 'pad')
  await click('build')
  assert.deepEqual(await config(), unfinished)
  await p.reload()
  await p.locator('.library').waitFor()
  const next = await drag('tank', 't-6', 'Attach below')
  assert.ok(Math.abs(next.x - first.x) < 6 && next.y > first.y, 'the joint should be under the dropped pod')
  await drag('engine', 'kite', 'Attach below')
  const pod = await inspect(0)
  assert.ok(
    Math.hypot(pod.x + pod.width / 2 - first.x, pod.y + pod.height / 2 - first.y) < 1,
    'growing the stack past the initial view must not move the pod',
  )
  await p.keyboard.press('Escape')
  const tank = await inspect(1)
  await p.keyboard.press('Escape')
  if (!mobile) {
    // The hangar, an off-axis part and a second part at another depth
    // must magnify about the same point, even in the perspective view.
    const scene = await bounds(p.locator('#scene'))
    const center = { x: scene.x + scene.width * 0.52, y: scene.y + scene.height * 0.47 }
    await click('in')
    for (const [i, before] of [pod, tank].entries()) {
      const after = await inspect(i)
      for (const axis of ['x', 'y'] as const) {
        const radius = before.width / 2
        const expected = (before[axis] + radius - center[axis]) * 1.35
        assert.ok(Math.abs(after[axis] + radius - center[axis] - expected) < 1, 'zoom displaced the part')
      }
      await p.keyboard.press('Escape')
    }
    await click('out')
    await p.mouse.move(first.x, first.y)
    await p.mouse.wheel(0, -250)
    await p.waitForFunction(() => document.querySelector('.buildBottom .zoom')?.textContent?.includes('1.49'))
    const underPointer = await inspect(0)
    assert.ok(Math.hypot(underPointer.x - pod.x, underPointer.y - pod.y) < 1, 'wheel zoom lost its focus')
    await p.keyboard.press('Escape')
    await p.mouse.move(first.x, first.y)
    await p.mouse.wheel(0, 250)
    await p.waitForFunction(() => document.querySelector('.buildBottom .zoom')?.textContent === '1×')
  }
  await inspect(0)
  await p.locator('.removePart').click()
  const exposedTank = await inspect(0)
  assert.ok(
    Math.hypot(tank.x - exposedTank.x, tank.y - exposedTank.y) < 1,
    'removing the nose moved the tank',
  )
  await p.keyboard.press('Escape')
  await drag('pod', 'scout', 'Attach above')
  const attachedTank = await inspect(1)
  assert.ok(
    Math.hypot(tank.x - attachedTank.x, tank.y - attachedTank.y) < 1,
    'attaching above moved the tank',
  )
  await p.keyboard.press('Escape')
  await click('resetZoom')
  assert.equal((await config()).nodes.length, 3)
  // Lift the tank directly from the vehicle, move it twice, and reinsert it.
  const loose = async () => (await profile(p)).loose
  const bay = await bounds(p.locator('#scene'))
  const y = bay.y + bay.height * (mobile ? 0.307 : 0.56)
  const axis = bay.width * (mobile ? 0.5 : 0.52)
  const left = mobile ? 58 : 478
  const right = mobile ? 332 : 920
  const stack = await config()
  if (!mobile) {
    await click('category-boost')
    const booster = button('fit-boost-twin-18')
    assert.match(await booster.innerText(), /18 t fuel · 450 kN\s+2,200 kg dry/)
    const start = await bounds(booster)
    await p.mouse.move(start.x + 20, start.y + 15)
    await p.mouse.down()
    await p.mouse.move(axis + 18, y, { steps: 4 })
    const preview = p.locator('#part-ghost')
    assert.equal(await preview.innerText(), 'Radial mount')
    for (const count of [2, 4, 1]) {
      await p.keyboard.press('x')
      assert.equal(await preview.innerText(), (count === 1 ? '' : count + '× ') + 'Radial mount')
    }
    await p.mouse.up()
    assert.equal((await config()).nodes[1].sides[0].copies, 1)
    await click('undo')
    assert.deepEqual(await config(), stack)
    await click('category-utility')
    // Place on the far copy, away from the default dot. The two linked
    // mounts follow their parent even though the toolbar started at 4×.
    await click('symmetry')
    await click('category-boost')
    await click('fit-boost-twin-18')
    await click('symmetry')
    await drag('fins', 'swept', 'Booster')
    await click('category-utility')
    const equipment = await bounds(button('fit-utility-solar-wing'))
    await p.mouse.move(equipment.x + 15, equipment.y + 10)
    await p.mouse.down()
    await p.mouse.move(480, 330, { steps: 3 })
    const dots = p.locator('[data-node="Booster"]')
    assert.equal(await dots.count(), 2)
    const far = await bounds(dots.last())
    await p.mouse.move(far.x + far.width / 2 + 18, far.y + far.height / 2 - 30, { steps: 4 })
    assert.match(await preview.innerText(), /2× Booster/)
    assert.match(await button('symmetry').innerText(), /Linked\s*2×/)
    assert.equal(await p.locator('[data-node="Booster"].snap').count(), 2)
    assert.ok((await bounds(dots.last())).y < far.y - 10)
    await p.mouse.up()
    assert.match(await button('symmetry').innerText(), /4×/)
    const group = (await config()).nodes[1].sides
    assert.deepEqual(
      group.map((m) => [m.slot, m.copies, !!m.onRadial]),
      [
        ['boost', 2, false],
        ['fins', 2, true],
        ['utility', 2, true],
      ],
    )
    await click('discard-1-0')
    assert.deepEqual(await config(), stack)
    await click('undo')
    assert.deepEqual((await config()).nodes[1].sides, group)
    for (let i = 0; i < 3; i++) await click('undo')
    assert.deepEqual(await config(), stack)
    await click('symmetry')
    await click('category-utility')
    const wing = await bounds(button('fit-utility-solar-wing'))
    await p.mouse.move(wing.x + 20, wing.y + 15)
    await p.mouse.down()
    await p.mouse.move(axis + 18, y, { steps: 4 })
    const ghost = p.locator('#part-ghost')
    await p.keyboard.press('x')
    assert.match(await ghost.innerText(), /2×/)
    await p.keyboard.press('x')
    assert.match(await ghost.innerText(), /4×/)
    await p.keyboard.press('c')
    assert.match(await button('angleSnap').innerText(), /5°/)
    assert.deepEqual(await config(), stack)
    await p.screenshot({ path: '/tmp/symmetry-preview.jpg' })
    await p.mouse.up()
    await p.waitForTimeout(180)
    const placed = await config()
    assert.equal(placed.mounts.length, 4)
    const degrees = (placed.mounts[0].angle * 180) / Math.PI
    assert.ok(Math.abs(degrees - Math.round(degrees / 5) * 5) < 1e-6)
    await p.screenshot({ path: '/tmp/symmetry-placed.jpg' })
    await p.mouse.click(axis + 18, y)
    await ghost.waitFor()
    await click('symmetry')
    await click('angleSnap')
    await p.mouse.move(axis + 12, y + 38, { steps: 4 })
    assert.match(await button('angleSnap').innerText(), /Free/)
    assert.ok(await ghost.isVisible())
    await p.mouse.click(axis + 12, y + 38)
    await p.waitForTimeout(180)
    assert.equal((await config()).mounts.length, 1)
    await click('undo')
    assert.deepEqual(await config(), placed)
    await p.mouse.click(axis + 18, y)
    await ghost.waitFor()
    await p.keyboard.press('x')
    await p.keyboard.press('Escape')
    await ghost.waitFor({ state: 'hidden' })
    assert.deepEqual(await config(), placed)
    await click('undo')
    await p.keyboard.press('c')
    assert.deepEqual(await config(), stack)
  }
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
  if (process.argv.includes('--gl')) {
    // Tilt far enough that an upright screen-space copy would miss the joint.
    // Even a stationary second click used to park the tank and engine.
    async function tilt(dy: number) {
      await p.mouse.move(left, y)
      await p.mouse.down()
      await p.mouse.move(left, y + dy, { steps: 4 })
      await p.mouse.up()
      await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())))
    }
    await tilt(120)
    const nose = await inspect(0)
    await p.keyboard.press('Escape')
    const px = nose.x + nose.width / 2 + 9,
      py = nose.y + nose.height / 2 + 14
    await p.mouse.move(px, py)
    await p.mouse.down()
    await p.mouse.move(px + 110, py + 15, { steps: 4 })
    assert.equal(await p.locator('#part-ghost').innerText(), 'Move vehicle')
    await release()
    assert.deepEqual(await config(), stack)
    const placed = await inspect(0)
    assert.ok(Math.hypot(placed.x - nose.x - 110, placed.y - nose.y - 15) < 5)
    await p.keyboard.press('Escape')
    await click('undo')
    const restored = await inspect(0)
    assert.ok(Math.hypot(restored.x - nose.x, restored.y - nose.y) < 1)
    await p.keyboard.press('Escape')
    await p.mouse.click(axis, y)
    await p.locator('#mount-target').waitFor({ state: 'visible' })
    await p.mouse.click(axis, y)
    assert.deepEqual(await config(), stack)
    assert.deepEqual(await loose(), [])
    await grab(axis, right)
    const socket = await joint()
    const connector = await bounds(p.locator('#attachmentNodes .connector'))
    assert.ok(
      Math.abs(socket.y + socket.height / 2 - connector.y - connector.height / 2) < 1,
      'the held section must retain its projected height at pickup',
    )
    await p.mouse.move(axis + 9, y)
    await p.locator('#mount-target').waitFor({ state: 'visible' })
    await release()
    assert.deepEqual(await config(), stack)
    assert.deepEqual(await loose(), [])
    await tilt(-120)
  }
  await grab(axis, right)
  assert.match(await p.locator('.removeDrop').innerText(), /and everything below/)
  const originalJoint = await joint()
  assert.deepEqual(await config(), stack, 'lifting must not edit the saved design')
  await release()
  assert.equal((await config()).tank, null)
  assert.deepEqual((await config()).nodes, [stack.nodes[0]], 'the engine moves with its tank')
  const parked = await loose()
  assert.deepEqual(parked[0].tail, [stack.nodes[2]])
  if (process.argv.includes('--gl')) assert.ok(parked[0].position, 'store the 3D parking position')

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
    await click('paint-7')
    await grab(axis, right)
    await button('undo').press('Enter')
    await release()
    assert.deepEqual(await config(), stack, 'a stale drag must not overwrite Undo')
    assert.deepEqual(await loose(), [])
    await p.mouse.click(axis, y)
    await p.keyboard.press('Delete')
    assert.deepEqual((await config()).nodes, [stack.nodes[0]])
    assert.deepEqual(await loose(), [])
    await click('undo')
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
    await click('resetZoom')
    assert.equal((await config()).nodes.length, 4)
    await p.keyboard.press('x')
    await drag('separator', 'radial-separator', 'Radial mount')
    const open = await config()
    assert.equal(open.nodes[1].sides[0].slot, 'separator')
    await p.reload()
    await p.locator('.library').waitFor()
    assert.deepEqual(await config(), open)
    await drag('tank', 't-6', 'Radial separator', 'pair')
    assert.equal(await p.locator('.stageRow').count(), 0)
    await drag('engine', 'kite', 'Side engines')
    assert.equal((await config()).nodes[1].sides[0].separator, 1)
    assert.equal(await p.locator('.stageRow').count(), 2)
    await p.screenshot({ path: '/tmp/free-branches.jpg' })
    const paired = await config()
    if (process.argv.includes('--gl')) {
      const motor = await inspect('1-0-0-engine')
      await p.keyboard.press('Escape')
      const cx = motor.x + motor.width / 2
      const cy = motor.y + motor.height / 2
      await p.mouse.move(cx, cy)
      await p.mouse.down()
      await p.mouse.move(cx + 50, cy, { steps: 3 })
      const tip = await bounds(p.locator('#attachmentNodes .connector'))
      assert.ok(Math.abs(tip.x + tip.width / 2 - cx - 50) < 5, 'the connector must follow the side motor')
      await p.keyboard.press('Escape')
      await release()
      assert.deepEqual(await config(), paired)
    }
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
    assert.deepEqual(await config(), open)
    await click('discard-1-0')
    await drag('tank', 't-6', 'Attach below')
    // Bring the new stage's lower socket into view before attaching the motor.
    await click('resetZoom')
    await drag('engine', 'kite', 'Attach below')
    await drag('separator', 'inline-separator', 'Inline joint')
    await click('fit-separator-inline-separator')
    assert.equal(await p.locator('.stageRow').count(), 2)
    await drag('tank', 'wisp', 'Insert')
    await click('resetZoom')
    await drag('engine', 'wisp', 'Insert')
    await click('resetZoom')
    await click('category-separator')
    await click('fit-separator-inline-separator')
    assert.equal(await p.locator('.stageRow').count(), 3)
    await p.screenshot({ path: '/tmp/free-full.jpg' })
    const before = await config()
    await p.reload()
    assert.deepEqual(await config(), before)
    assert.equal(await p.locator('body').getAttribute('data-view'), 'build')
    await p.waitForTimeout(300)
    const row = await bounds(p.locator('[data-source="3"]'))
    await p.mouse.move(row.x + 25, row.y + 12)
    await p.mouse.down()
    await p.mouse.move(220, 300, { steps: 5 })
    await p.mouse.up()
    assert.deepEqual((await config()).nodes, before.nodes.slice(0, 3))
    await click('undo')
    assert.deepEqual(await config(), before)
    await p.keyboard.press('x')
    await drag('tank', 't-6', 'Side tanks')
    await drag('engine', 'kite', 'Side engines')
    await drag('separator', 'radial-separator', 'Radial joint')
    await click('openPipes')
    const port = (n: number) => p.locator('.pipeOverlay [data-port="' + n + '"]')
    await port(4).click()
    await p.mouse.move(540, 300)
    assert.equal(await p.locator('.pipeOverlay line.pending').count(), 2)
    await port(3).hover()
    assert.equal(await p.locator('.pipeOverlay path.pending').count(), 2)
    await p.screenshot({ path: '/tmp/pipe-preview.jpg' })
    await port(3).click()
    assert.equal((await config()).pipes?.length, 2)
    await click('undo')
    assert.equal((await config()).pipes, undefined)
    await p.getByLabel('Connect individual tanks').click()
    await port(4).click()
    await port(0).click()
    assert.match(await p.locator('#pipeTool small').innerText(), /Out of reach/)
    assert.equal((await config()).pipes, undefined)
    await port(3).click()
    assert.equal((await config()).pipes?.length, 1)
    await click('pipe-reverse-0')
    await click('pipe-remove-0')
    assert.equal((await config()).pipes, undefined)
    await p.getByLabel('Mirror pumps on matching tanks').click()
    await port(4).click()
    await port(3).click()
    await click('pipe-reverse-0-all')
    assert.equal((await config()).pipes?.[0].from, (await config()).pipes?.[1].from)
    await click('undo')
    await p.reload()
    assert.equal((await config()).pipes?.length, 2)
    await p.waitForTimeout(350)
    await p.screenshot({ path: '/tmp/pump-assembly.jpg' })
    await click('pad')
    await click('stage')
    await p.waitForSelector('#clock', { timeout: 16000 })
    assert.equal(await p.locator('.stageRow').count(), 4)
    assert.match(await p.locator('.stages .pump').innerText(), /kg\/s/)
    await p.screenshot({ path: '/tmp/pump-flight.jpg' })
    await button('stage').click({ timeout: 16000 })
    await p.waitForFunction(() => document.querySelectorAll('.stageRow').length === 3)
    assert.equal(await p.locator('.stages .pump').count(), 0)
    assert.deepEqual(errors, [])
    console.log(
      'Drag, snap, paired side engines, serial stages, removal, persistence and undo, launch and separation passed',
    )
  }
} finally {
  await browser.close()
}

import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { installFlightDriver } from './flight-driver.mjs'
import { assemble, waitForChuteWindow } from './vehicle.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-webgl'] })
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      offline: true,
      hasTouch: width === 390,
    })
    const touch = width === 390 && (await page.context().newCDPSession(page))
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    const run = await installFlightDriver(page)
    const order = () =>
      page
        .locator('#stageRail [data-stage]')
        .evaluateAll((rows) =>
          rows.map((r) => [...r.querySelectorAll('.stageAction')].map((a) => a.dataset.move).join('+')),
        )
    async function drag(from, to, edge = 0, advance = false) {
      const start = await page.locator(from).boundingBox()
      const end = await page.locator(to).boundingBox()
      const x = start.x + start.width / 2,
        y = start.y + start.height / 2
      const u = end.x + end.width / 2,
        v = edge < 0 ? end.y + 3 : edge > 0 ? end.y + end.height - 3 : end.y + end.height / 2
      const point = (type, x, y) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
      if (touch) {
        await point('touchStart', x, y)
        await point('touchMove', u, v)
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(u, v, { steps: 5 })
      }
      if (advance) await run(2)
      assert.ok(await page.locator('[data-cue]').count(), from + ' to ' + to)
      const ghost = page.locator('.stageGhost')
      assert.ok(await ghost.locator('svg').count())
      assert.doesNotMatch(await ghost.textContent(), /Cancel/)
      const pos = await ghost.boundingBox()
      assert.ok(
        (Math.abs(pos.x - (u - start.width / 2)) < 70 ||
          (from.includes('stageNumber') && u >= pos.x && u <= pos.x + pos.width)) &&
          Math.abs(pos.y - v) < 80,
        'dragged action follows the pointer',
      )
      if (touch) await point('touchEnd')
      else await page.mouse.up()
      assert.equal(await page.locator('.stageGhost').count(), 0)
    }
    await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
    await assemble(page)
    await run('build', 'category-chute', 'fit-chute-parachute', 2)
    assert.ok(await page.locator('[data-do=pad]').last().isEnabled())
    await run('staging', 'stagePack-1', 'stagePack-2', 'earlier-chute2', 1)
    assert.equal(await page.locator('.stageItem.deploy').count(), 3)
    await run('stagePack-1', 'stagePack-2', 'joint-0', 'later-2', 1)

    assert.equal(await page.locator('.stageGroup').count(), 6)
    const number = (i) => '.stageGroup[data-stage="' + i + '"] .stageNumber'
    await page.locator(number(5)).scrollIntoViewIfNeeded()
    await drag(number(5), number(4))
    assert.ok(await page.locator('.stageGroup[data-stage="4"] .deploy').count())
    await drag(number(4), number(5))
    await drag('.stageGroup [data-move="c0"]', '.stageGroup [data-move="d0"]', -1)
    assert.equal(await page.locator('.stageGroup[data-stage="4"] .stageItem').count(), 2)
    await page.locator('.stageSequence [data-insert="5"]').click()
    await drag('.stageGroup [data-move="c0"]', '.stageGroup .stageBlank')
    assert.ok(await page.locator('.stageGroup[data-stage="5"] .deploy').count())
    await run('close', 'stageList', 1)
    const rows = page.locator('.stageStrip')
    assert.equal(await rows.count(), 6)
    assert.ok((await rows.first().boundingBox()).y > (await rows.last().boundingBox()).y)
    const group = (i) => '#stageRail [data-stage="' + i + '"] .stageNumber'
    const action = (id) => '#stageRail .stageAction[data-move="' + id + '"]'
    const gap = (i) => '#stageRail [data-insert="' + i + '"]'
    const initial = await order()
    assert.equal(initial[0], 'i3+i2')
    await drag(action('i3'), gap(1))
    assert.deepEqual((await order()).slice(0, 3), ['i2', 'i3', 'd2'])
    await drag(action('i3'), action('i2'))
    assert.deepEqual(await order(), initial)
    await rows.first().click()
    const boosterMenu = page.locator('#stageRail .stageItem[data-move="i3"] select')
    await boosterMenu.selectOption({ label: 'New stage after this one' })
    assert.deepEqual((await order()).slice(0, 2), ['i2', 'i3'])
    await rows.nth(1).click()
    await boosterMenu.selectOption({ label: '06 · Launch' })
    assert.deepEqual(await order(), initial)
    await page.locator(gap(6)).click()
    assert.deepEqual(await order(), [...initial, ''])
    await page.locator('#stageRail .stageBlank button').click()
    assert.deepEqual(await order(), initial)
    await page.locator(gap(3)).click()
    assert.equal((await order())[3], '')
    await run('undo')
    assert.deepEqual(await order(), initial)
    await drag(action('c0'), action('d0'), 1)
    assert.equal((await order()).at(-1), 'd0+c0')
    await drag(action('c0'), gap(5))
    assert.deepEqual(await order(), initial)
    assert.ok((await page.locator(action('i2')).boundingBox()).y > (await rows.first().boundingBox()).y + 15)
    await drag(group(5), group(4))
    assert.deepEqual((await order()).slice(-2), ['c0', 'd0'])
    await run('undo')
    assert.deepEqual(await order(), initial)
    await drag(action('i1'), group(2))
    assert.deepEqual((await order()).slice(2), ['d1+i1', 'd0', 'c0'])
    await drag(action('i1'), group(2), -1)
    assert.deepEqual(await order(), initial)
    await rows.last().click()
    await run('earlier-0')
    assert.equal(await rows.count(), 5)
    await run('undo')
    assert.equal(await rows.count(), 6)
    await page.keyboard.press('Escape')
    assert.equal(await rows.count(), 0)
    await run('pad', 'stageList', 1)
    await drag(action('i3'), gap(1))
    await run('launch', 14)
    assert.equal(await page.locator('.stageNext').textContent(), 'Ignite Twin 18')
    await run('stage', 1, 'stageLock', 1)
    assert.equal(await rows.count(), 5)
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await drag(group(4), group(3), 0, true)
    assert.deepEqual((await order()).slice(-2), ['c0', 'd0'])
    await drag(group(3), group(4))
    assert.deepEqual((await order()).slice(-2), ['d0', 'c0'])
    await page.locator(gap(0)).click()
    assert.equal((await order())[0], '')
    assert.equal(await page.locator('#stageRail [data-next]').getAttribute('data-stage'), '1')
    await page.locator('#stageRail .stageBlank button').click()
    await drag(action('c0'), action('d0'), -1, true)
    assert.deepEqual((await order()).at(-1), 'd0+c0')
    await page.locator(gap(4)).click()
    await drag(action('c0'), '#stageRail .stageBlank', 0, true)
    assert.deepEqual((await order()).slice(-2), ['d0', 'c0'])
    await rows.nth(2).click()
    await run('earlier-2', 1)
    assert.equal(await rows.count(), 4)
    await rows.nth(1).click()
    await run('later-2', 1)
    assert.equal(await rows.count(), 5)
    assert.ok(await page.locator('[data-do=stage]').isDisabled())
    await run('stageLock', 'stage', 'staging', 'earlier-1', 'later-1', 'close', 2)
    for (const action of ['stageList', 'staging', 'stageLock', 'stage']) {
      assert.ok(
        await page.locator('.stages [data-do=' + action + ']').evaluate((button) => {
          const r = button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }),
        action + ' must be reachable',
      )
    }
    await run('stage', 1)
    assert.equal(await page.locator('.stageNext').textContent(), 'Ignite Meridian')
    await run('stage', 1)
    assert.equal(await page.locator('.stageNext').textContent(), 'Separate Capsule')
    if (width === 390) {
      await run(
        'revert',
        'restart',
        'build',
        'defaults',
        'fit-pod-scout',
        'category-chute',
        'fit-chute-parachute',
        'fit-chute-drogue',
        'fit-chute-radial-parachute',
        'category-separator',
        'fit-separator-inline-separator',
        'category-upper',
        'fit-upper-wisp',
        'category-separator',
        'fit-separator-inline-separator',
        'category-tank',
        'fit-tank-t-6',
        'category-engine',
        'fit-engine-kite',
        'category-fins',
        'fit-fins-swept',
        'pad',
        'launch',
        12,
        'warp',
        'warp',
        'warp',
        6,
      )
      await page.keyboard.press('Space')
      await run(12)
      await page.keyboard.press('Space')
      await run(1)
      assert.equal(await rows.count(), 2)
      assert.equal(await page.locator('.stageNext').textContent(), 'Deploy Drogue')
      assert.ok(await page.locator('.unpowered [data-do=stage]').isVisible())
      await waitForChuteWindow(page)
      assert.ok(await page.locator('.chuteState .Safe').isVisible())
      await page.keyboard.press('Space')
      await run(1)
      assert.match(await page.locator('.stageNext').textContent(), /Parachute.*Radial parachute/)
      assert.equal(await page.locator('.chuteState .Safe').count(), 2)
      await page.keyboard.press('Space')
      await run(4)
      assert.match(await page.locator('#phase').innerText(), /Parachute/)
      await run(240)
      assert.ok(await page.locator('.surfaceLog').isVisible())
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Mouse and touch stage drags, lock, split ignition and manual parachute recovery passed')
} finally {
  await browser.close()
}

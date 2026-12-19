import { bounds, singleTouch, launchChrome, collectErrors } from './browser-helpers.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { profile } from './saved-profile.ts'
import { installFlightDriver } from './flight-driver.ts'
import { assemble, waitForChuteWindow } from './vehicle.ts'

const browser = await launchChrome('canvas')
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      offline: true,
      hasTouch: width === 390,
    })
    const touch = width === 390 && singleTouch(await page.context().newCDPSession(page))
    const errors = collectErrors(page, 'page')
    const run = await installFlightDriver(page)
    const order = () =>
      page
        .locator('#stageRail [data-stage]')
        .evaluateAll((rows) =>
          rows.map((r) =>
            [...r.querySelectorAll('.stageAction')].map((a) => a.getAttribute('data-move')).join('+'),
          ),
        )
    async function drag(from: string, to: string, edge = 0, advance = false) {
      const start = await bounds(page.locator(from))
      const end = await bounds(page.locator(to))
      const x = start.x + start.width / 2,
        y = start.y + start.height / 2
      const u = end.x + end.width / 2,
        v = edge < 0 ? end.y + 3 : edge > 0 ? end.y + end.height - 3 : end.y + end.height / 2
      if (touch) {
        await touch('touchStart', x, y)
        await touch('touchMove', u, v)
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(u, v, { steps: 5 })
      }
      if (advance) await run(2)
      assert.ok(await page.locator('[data-cue]').count(), from + ' to ' + to)
      const ghost = page.locator('.stageGhost')
      assert.ok(await ghost.locator('svg').count())
      assert.doesNotMatch(await ghost.innerText(), /Cancel/)
      const pos = await bounds(ghost)
      assert.ok(
        (Math.abs(pos.x - (u - start.width / 2)) < 70 ||
          (from.includes('stageNumber') && u >= pos.x && u <= pos.x + pos.width)) &&
          Math.abs(pos.y - v) < 80,
        'dragged action follows the pointer',
      )
      if (touch) await touch('touchEnd')
      else await page.mouse.up()
      assert.equal(await page.locator('.stageGhost').count(), 0)
    }
    await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
    await assemble(page)
    const stage = page.locator('[data-do=stage]')
    if (touch) {
      await run(2)
      assert.equal(await page.locator('#percent').innerText(), '0%')
      await stage.tap()
      await page.locator('#clock').waitFor()
      assert.equal(await page.locator('#percent').innerText(), '100%')
      assert.equal(await page.locator('.stageNext').innerText(), 'Separate 2× B-18')
      await stage.tap()
      await page.locator('.stageRow').nth(2).waitFor({ state: 'detached' })
      assert.equal(await page.locator('.stageRow').count(), 2)
      await run('revert', 'restoreLaunch')
      await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    }
    await run('build', 'category-chute', 'fit-chute-parachute', 2)
    assert.ok(await page.locator('[data-do=pad]').last().isEnabled())
    await run('staging', 'stagePack-1', 'stagePack-2', 'earlier-chute2', 1)
    assert.equal(await page.locator('.stageItem.deploy').count(), 3)
    await run('stagePack-1', 'stagePack-2', 'joint-0', 'later-2', 1)

    assert.equal(await page.locator('.stageGroup').count(), 6)
    const number = (i: number) => '.stageGroup[data-stage="' + i + '"] .stageNumber'
    await page.locator(number(5)).scrollIntoViewIfNeeded()
    await drag(number(5), number(4))
    assert.ok(await page.locator('.stageGroup[data-stage="4"] .deploy').count())
    await drag(number(4), number(5))
    await drag('.stageGroup [data-move="c0"]', '.stageGroup [data-move="d0"]', -1)
    assert.equal(await page.locator('.stageGroup[data-stage="4"] .stageItem').count(), 2)
    await page.locator('.stageSequence [data-insert="5"]').click()
    await drag('.stageGroup [data-move="c0"]', '.stageGroup .stageBlank')
    assert.ok(await page.locator('.stageGroup[data-stage="5"] .deploy').count())
    await run('close', 1)
    const toggle = page.locator('[data-do=stageList]')
    const corner = await bounds(toggle)
    assert.ok(width - corner.x - corner.width < 42 && 844 - corner.y - corner.height < 42)
    await toggle.click()
    await page.locator('#stageRail').waitFor()
    assert.deepEqual(await bounds(toggle), corner)
    const rail = await bounds(page.locator('#stageRail'))
    assert.ok(Math.abs(rail.x + rail.width - corner.x - corner.width) < 1)
    if (!touch) {
      const summary = await bounds(page.locator('.summary'))
      assert.ok(summary.y + summary.height <= rail.y)
    }
    const rows = page.locator('.stageStrip')
    assert.equal(await rows.count(), 6)
    assert.ok((await bounds(rows.first())).y > (await bounds(rows.last())).y)
    const group = (i: number) => '#stageRail [data-stage="' + i + '"] .stageNumber'
    const action = (id: string) => '#stageRail .stageAction[data-move="' + id + '"]'
    const gap = (i: number) => '#stageRail [data-insert="' + i + '"]'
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
    assert.ok((await bounds(page.locator(action('i2')))).y > (await bounds(rows.first())).y + 15)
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
    const next = page.locator('.stageNext')
    assert.match(await next.innerText(), /Ignite Vector/i)
    const design = (await profile(page)).config
    const tanks = page.locator('.stageLabel b')
    const fuel = await tanks.allTextContents()
    assert.deepEqual(fuel, ['100%', '100%', '100%'])
    assert.equal(await page.locator('#percent').innerText(), '0%')
    await run(20)
    assert.deepEqual(await tanks.allTextContents(), fuel)
    assert.match(await page.locator('#speed').innerText(), /^0 m\/s$/)
    await page.keyboard.down('Space')
    await page.keyboard.down('Space')
    assert.equal(await next.textContent(), 'Ignite 2× B-18')
    await run(2)
    assert.equal(await next.textContent(), 'Ignite 2× B-18')
    await page.keyboard.up('Space')
    await page.keyboard.press('Space')
    await run(1, 'stageLock', 1)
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
    await run('revert', 'restoreLaunch')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    await run('build')
    assert.deepEqual((await profile(page)).config, design)
    if (width === 390) {
      await run(
        'defaults',
        'fit-pod-scout',
        'category-chute',
        'fit-chute-parachute',
        'fit-chute-drogue',
        'fit-chute-radial-parachute',
        'category-separator',
        'fit-separator-inline-separator',
        'category-tank',
        'fit-tank-wisp',
        'category-engine',
        'fit-engine-wisp',
        'category-separator',
        'fit-separator-inline-separator',
        'category-tank',
        'fit-tank-t-6',
        'category-engine',
        'fit-engine-kite',
        'category-fins',
        'fit-fins-swept',
        'pad',
        'stage',
        'warp',
        'warp',
        'warp',
        38,
      )
      await page.keyboard.press('Space')
      await run(75)
      await page.keyboard.press('Space')
      await run(1)
      assert.equal(await rows.count(), 2)
      assert.equal(await page.locator('.stageNext').textContent(), 'Deploy Drogue')
      assert.ok(await page.locator('.unpowered [data-do=stage]').isVisible())
      await waitForChuteWindow(page)
      assert.ok(await page.locator('.chuteState .Safe').isVisible())
      await page.keyboard.press('Space')
      await run(1)
      assert.match(await page.locator('.stageNext').innerText(), /Parachute.*Radial parachute/)
      assert.equal(await page.locator('.chuteState .Safe').count(), 2)
      await page.keyboard.press('Space')
      await run(4)
      assert.match(await page.locator('#phase').innerText(), /Parachute/)
      // The descent runs at 4× physics warp instead of 25×.
      await run(1500)
      assert.ok(await page.locator('.surfaceLog').isVisible())
    }
    if (!touch) {
      await run(
        'defaults',
        'fit-pod-scout',
        'category-tank',
        'fit-tank-t-64',
        'category-engine',
        'fit-engine-kite',
        'pad',
      )
      assert.equal(await next.innerText(), 'Insufficient thrust')
      assert.ok(await stage.isDisabled())
      await page.keyboard.press('Space')
      assert.equal(await next.innerText(), 'Insufficient thrust')
      await run('build', 'category-engine', 'fit-engine-vector')
      await page.locator('header [data-do=pad]').click()
      assert.equal(await next.innerText(), 'Ignite Vector')
      if (!(await rows.count())) await run('stageList')
      await drag(action('i1'), gap(1))
      assert.equal(await next.innerText(), 'Add ignition to Launch')
      assert.ok(await stage.isDisabled())
      await drag(action('i1'), '#stageRail .stageBlank')
      assert.equal(await next.innerText(), 'Ignite Vector')
      await page.keyboard.press('Space')
      assert.equal(await page.locator('#percent').innerText(), '100%')
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Mouse and touch stage drags, lock, split ignition and manual parachute recovery passed')
} finally {
  await browser.close()
}

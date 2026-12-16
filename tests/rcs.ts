import { savedStack } from './saved-profile.ts'
import { bounds } from './browser-helpers.ts'
import { required } from '../src/required.ts'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { defaults } from '../src/flight/sim.ts'
import { handoff } from '../src/campaign/handoff.ts'
import { referenceStack } from './vehicle.ts'
import { installFlightDriver } from './flight-driver.ts'

for (const mobile of [true, false]) {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [mobile ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
  })
  try {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 }
    const page = await browser.newPage({ viewport, hasTouch: mobile })
    page.setDefaultTimeout(15000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const run = await installFlightDriver(page)
    const url = pathToFileURL('dist/Apogee.html').href + '?mode=sandbox'
    const tap = (x: number, y: number) => (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
    const press = async (selector: string) => {
      const r = await bounds(page.locator(selector))
      await tap(r.x + r.width / 2, r.y + r.height / 2)
    }
    await page.goto(url)
    await run(
      ...referenceStack,
      'category-utility',
      'symmetry',
      'fit-utility-surge-rcs',
      'fit-utility-axis-reaction-wheel',
      1,
    )
    const design = await savedStack(page)
    assert.equal(design.nodes[1].sides[0].copies, 2)
    assert.equal(design.nodes[1].sides[1].copies, 2)
    await run('pad', 'launch', 14, 'controls', 1)
    const wheels = page.locator('[data-do=wheels]')
    assert.match(required(await wheels.getAttribute('aria-label')), /48 kN·m/)
    assert.equal(await wheels.getAttribute('aria-pressed'), 'true')
    await press('[data-do=wheels]')
    assert.equal(await wheels.getAttribute('aria-pressed'), 'false')
    await press('[data-do=wheels]')
    assert.equal(await wheels.getAttribute('aria-pressed'), 'true')
    await run('controls', 1)
    if (!mobile) {
      const power = async () => Number(await page.locator('#power').inputValue())
      // Let the browser distinguish a held modifier from a shortcut before ticking the flight.
      const settleKey = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 120)))
      await page.keyboard.down('ControlLeft')
      await settleKey()
      await run(3)
      await page.keyboard.up('ControlLeft')
      await run(1)
      const reduced = await power()
      assert.ok(reduced > 0 && reduced < 100)
      await run(1)
      assert.equal(await power(), reduced)
      await page.keyboard.down('ShiftLeft')
      await settleKey()
      await run(2)
      await page.keyboard.up('ShiftLeft')
      await run(1)
      const raised = await power()
      assert.ok(raised > reduced && raised < 100)
      await page.keyboard.down('ShiftLeft')
      await page.keyboard.press('h')
      await settleKey()
      await run(2)
      await page.keyboard.up('ShiftLeft')
      await page.keyboard.press('h')
      await run(1)
      assert.equal(await power(), raised)
      await page.keyboard.press('x')
      await run(1)
      assert.equal(await power(), 0)
      await page.keyboard.press('z')
      await run(1)
      assert.equal(await power(), 100)
    }
    if (mobile) await press('.rcsSwitch')
    else await page.keyboard.press('r')
    await run(1)
    assert.equal(await page.locator('.translatePad button').count(), 6)
    const covered = await page.locator('.rocketRcs button').evaluateAll((buttons) =>
      buttons
        .filter((b) => {
          const r = b.getBoundingClientRect()
          return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        })
        .map((b) => b.dataset.do),
    )
    assert.deepEqual(covered, [])
    const session = await page.context().newCDPSession(page)
    if (mobile) {
      const r = await bounds(page.locator('[data-do=forward]'))
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }],
      })
    } else await page.keyboard.down('h')
    await run(5)
    if (mobile) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    else await page.keyboard.up('h')
    const meter = page.locator('.rcsSwitch')
    const remaining = await meter.getAttribute('aria-label')
    assert.ok(remaining)
    assert.doesNotMatch(remaining, /120\.0 kg/)
    await run(4)
    assert.equal(await meter.getAttribute('aria-label'), remaining)
    await page.keyboard.press('r')
    assert.equal(await page.locator('.translatePad').count(), 0)
    const checkpoint = handoff(
      2,
      { score: 90, touchdown: { x: 2, vx: 0, vy: -1, remaining: 0.9, time: 12 } },
      defaults,
    )
    await page.addInitScript(
      (checkpoint) => localStorage.setItem('apogee-flight-v1', JSON.stringify({ name: 'Field', checkpoint })),
      checkpoint,
    )
    await page.goto(url)
    await run('program', 'loadFlight', 'pause', 2)
    const [x, y] = mobile ? [105, 491] : [370, 233]
    await tap(x, y)
    await run(1)
    const menu = page.locator('.evaMenu')
    const box = await bounds(menu)
    assert.ok(
      box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width &&
        box.y + box.height <= viewport.height,
    )
    assert.ok(
      box.x <= x &&
        box.x + box.width >= x &&
        Math.min(Math.abs(box.y - y), Math.abs(box.y + box.height - y)) <= 12,
    )
    assert.match(await menu.innerText(), /Board/)
    await press('.evaMenu [data-do=inspectEva]')
    assert.match(await menu.innerText(), /main fuel/)
    await page.keyboard.press('Escape')
    assert.equal(await menu.count(), 0)
    await tap(x, y)
    await press('.evaMenu [data-do=eva]')
    await run(1)
    assert.equal(await page.locator('.crewPicker').count(), 0)
    await run('eva', 1)
    for (const key of 'wd') await page.keyboard.down(key)
    await run(6)
    for (const key of 'wd') await page.keyboard.up(key)
    await run(2)
    assert.match(await page.locator('.evaPrompt').innerText(), /Take sample/i)
    if (mobile) await tap(190, 543)
    else await tap(640, 418)
    await run(1)
    assert.match(await menu.innerText(), /Take sample/i)
    await press('.evaMenu [data-do=sample]')
    await run(1)
    assert.match(await page.locator('.evaInfo').innerText(), /Sample secured/)
    assert.deepEqual(errors, [])
    console.log(
      mobile ? 'Touch / Canvas' : 'Keyboard / WebGL',
      'reaction wheels, rocket RCS, anchored menus, inspection, boarding and sampling passed',
    )
  } finally {
    await browser.close()
  }
}

import assert from 'node:assert/strict'
import { launchChrome, collectErrors, bounds } from './browser-helpers.ts'
import { pathToFileURL } from 'node:url'
import { savedStack } from './saved-profile.ts'
import { fit, mount } from './assembly-helpers.ts'
import { parts, emptyDesign } from '../src/vehicle/parts.ts'
for (const renderer of ['canvas', 'webgl'] as const) {
  const b = await launchChrome(renderer)
  try {
    const p = await b.newPage({
      viewport: { width: renderer === 'canvas' ? 390 : 1366, height: 844 },
      hasTouch: renderer === 'canvas',
    })
    p.setDefaultTimeout(15000)
    const errors = collectErrors(p, 'page')
    const motor = parts.engine[1],
      core = fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[0]), motor)
    const tanks = mount(core, parts.tank[3], { host: 1, at: 0.5, angle: Math.PI / 2 }, 4)
    const config = fit(mount(tanks, motor, { host: 1, branch: 0 }), parts.separator[1])
    await p.addInitScript(
      (config) =>
        localStorage.setItem(
          'apogee-v1',
          JSON.stringify({ config, workshops: { sandbox: { config, location: 'build' } } }),
        ),
      config,
    )
    await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
    await p.waitForTimeout(450)
    await p.locator('[data-do=inspectParts]').click()
    const panel = p.locator('.partInspector')
    async function inspect(key: string) {
      await p.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      })
      for (let n = 0; n < 24; n++) {
        if ((await panel.count()) && (await panel.getAttribute('data-part')) === key) return
        await p.keyboard.press('g')
      }
      assert.fail('Cannot reach ' + key)
    }
    await inspect('1-0-0')
    const marks = p.locator('.inspectionLayer circle')
    await marks.first().waitFor()
    assert.equal(await marks.count(), 4)
    const mark = await bounds(marks.first())
    await p.keyboard.press('Escape')
    const x = mark.x + mark.width / 2,
      y = mark.y + mark.height / 2
    if (renderer === 'canvas') await p.touchscreen.tap(x, y)
    else await p.mouse.click(x, y, { button: 'right' })
    await panel.waitFor()
    assert.equal(await panel.getAttribute('data-part'), '1-0-0')
    assert.equal(await panel.locator('select, .tabs').count(), 0)
    const box = await bounds(panel)
    assert.ok(Math.abs(box.y - y - (renderer === 'canvas' ? 12 : -16)) < 2)
    assert.ok(box.x >= 6 && box.x + box.width <= (renderer === 'canvas' ? 384 : 1360))
    if (renderer === 'webgl') {
      await p.setViewportSize({ width: 1366, height: 165 })
      await panel.locator('.tabs').waitFor()
      await panel.locator('[aria-label="Specs"]').click()
      assert.match(await panel.innerText(), /Impact/)
      await p.setViewportSize({ width: 1366, height: 844 })
      await panel.locator('.tabs').waitFor({ state: 'detached' })
    }
    const slider = p.locator('#partFill')
    const range = await bounds(slider)
    const left = range.x + range.width * 0.32,
      middle = range.y + range.height / 2
    if (renderer === 'canvas') await p.touchscreen.tap(left, middle)
    else {
      await p.mouse.move(range.x + range.width - 8, middle)
      await p.mouse.down()
      await p.mouse.move(left, middle, { steps: 4 })
      await p.mouse.up()
    }
    const load = Number(await slider.inputValue())
    assert.ok(load > 20 && load < 40)
    await slider.press('ArrowLeft')
    assert.equal(Number(await slider.inputValue()), load - 1)
    await inspect('1-0-1')
    assert.equal(Number(await slider.inputValue()), load - 1)
    await p.locator('.scope').click()
    assert.equal(await marks.count(), 1)
    await slider.press('Home')
    await inspect('1-0-0')
    assert.equal(Number(await slider.inputValue()), load - 1)
    assert.equal(await marks.count(), 1)
    const remove = p.locator('.partInspector .removePart')
    assert.match(await remove.innerText(), /Remove all 4 copies/)
    await remove.click()
    assert.equal((await savedStack(p)).nodes[1].sides.length, 0)
    assert.equal(await panel.count(), 0)
    await p.locator('[data-do=undo]').click()
    await p.locator('[data-do=inspectParts]').click()
    await inspect('1')
    await remove.click()
    assert.deepEqual(
      (await savedStack(p)).nodes.map((n) => n.slot),
      ['pod', 'engine'],
    )
    await p.locator('[data-do=undo]').click()
    await p.locator('.primary[data-do=pad]').click()
    await p.locator('body[data-view=pad]').waitFor()
    await p.keyboard.press('g')
    await inspect('1-0-1')
    assert.equal(await remove.count(), 0)
    assert.equal(await slider.count(), 0)
    assert.equal(await p.locator('meter[aria-label=Propellant]').getAttribute('value'), '0')
    await p.keyboard.press('Space')
    await p.locator('body.flying').waitFor()
    if (!(await panel.count())) await p.keyboard.press('g')
    await inspect('1-0-0')
    assert.equal(await remove.count(), 0)
    assert.equal(await slider.count(), 0)
    assert.ok(
      Number(await p.locator('meter[aria-label=Propellant]').getAttribute('value')) <= (load - 1) * 120,
    )
    assert.deepEqual(errors, [])
    console.log('Inspected individual tanks on ' + renderer)
  } finally {
    await b.close()
  }
}

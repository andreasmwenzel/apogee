import { assemble, returnFlight } from './vehicle.mjs'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const mobile = process.argv.includes('--mobile')
const browser = await chromium.launch({
  channel: 'chrome',
  args: [mobile ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({
    offline: true,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1120, height: 770 },
  })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.addInitScript(() => {
    let frames = [],
      now
    window.requestAnimationFrame = (fn) => frames.push(fn)
    window.run = (...actions) => {
      for (const a of actions) {
        if (typeof a === 'number') {
          now ??= performance.now()
          for (let j = 0; j < a; j++) {
            now += 250
            const queue = frames
            frames = []
            for (const cb of queue) cb(now)
          }
        } else {
          const b = document.querySelector('[data-do="' + a + '"]')
          if (!b || b.disabled) throw Error(a + ' unavailable ' + document.body.innerText)
          b.click()
        }
      }
      return [
        document.querySelector('#clock')?.innerText,
        document.querySelector('#phase')?.innerText,
        document.querySelector('#alt')?.innerText,
      ]
    }
  })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  if (!process.argv.includes('--navigation'))
    await p.evaluate(() =>
      run(
        'build',
        'category-chute',
        'fit-chute-parachute',
        'category-separator',
        'fit-separator-inline-separator',
        'pad',
      ),
    )
  const run = async (...args) => console.log(...args, await p.evaluate((args) => run(...args), args))
  const shot = async (name) => p.screenshot({ path: '/tmp/mission-' + name + '.jpg', quality: 90 })

  if (!process.argv.includes('--navigation')) {
    await run('build', 'category-utility', 'fit-utility-survey-camera', 'pad')
    assert.equal(
      await p.evaluate(() => JSON.parse(localStorage.getItem('apogee-v1')).config.mounts.length),
      1,
    )
  }
  await run('flightPlan', 'pilot-assist', 'acceptPlan', 'launch', 12, 'warp', 'warp', 'warp', 34)
  if (mobile) {
    // The narrow-screen fallback uses a 2D vehicle and the same Preact
    // instruments as the 3D view. Check for controls covered by panels.
    async function checkControls() {
      const covered = await p.evaluate(() =>
        Array.from(document.querySelectorAll('#hud button[data-do]'))
          .filter((b) => b.offsetWidth && getComputedStyle(b).visibility !== 'hidden' && !b.disabled)
          .flatMap((b) => {
            const r = b.getBoundingClientRect()
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            return b.contains(top) ? [] : [b.dataset.do]
          }),
      )
      assert.deepEqual(covered, [])
    }
    await checkControls()
    await run('program', 'saveFlight', 'close', 'map', 'maneuver', 'atPe')
    await p.evaluate(() => {
      const input = document.querySelector('#dv-prograde')
      input.value = 100
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.blur()
    })
    await run(1, 'appendNode', 'atAp', 'circularize', 2)
    const predicted = await p
      .locator('#prediction div')
      .evaluateAll((els) => els.map((el) => el.textContent.slice(el.firstChild.textContent.length)))
    assert.equal(predicted.length, 3)
    await run('execute', 46)
    const actual = await p.locator('#orbital').textContent()
    assert.ok(
      predicted.every((s) => actual.includes(s)),
      actual,
    )
    await run('program', 'loadFlight', 'restoreFlight', 'pause', 'moons', 3)
    await checkControls()
    await run('transfer', 'depart', 85, 'pad', 1)
    await checkControls()
    await run('land', 86)
    await checkControls()
    await run('eva', 1)
    await checkControls()
    await run('jump', 2)
    assert.equal(await p.locator('[data-do=eva]').count(), 0)
    await run('crewPrev', 1)
    assert.equal(await p.locator('.crewPicker b').textContent(), 'Luma')
  } else if (process.argv.includes('--navigation')) {
    await run('program', 'saveFlight', 'close', 'dock', 22)
    await shot('station')
    await run(36)
    await shot('docked')
    assert.match(await p.locator('#phase').textContent(), /Docked/)
    await run('refuel', 'undock', 'program', 'loadFlight', 'restoreFlight', 'pause', 'map')
    await p.selectOption('#world', '3')
    await run(4, 'transfer')
    await shot('route')
    await run('departPlanet', 68)
    await shot('solar')
    await run(100, 'pad', 1)
    await shot('ares')
    assert.match(await p.locator('#phase').textContent(), /Ares/)
  } else {
    await run('moons', 'transfer', 'depart', 85, 'pad', 1)
    await shot('orbit')
    await run('land', 56)
    await shot('descent')
    await run(30)
    await shot('landed')
    assert.match(await p.locator('.surfaceLog').innerText(), /Selene/)
    await p.mouse.move(590, 410)
    await p.mouse.down()
    await p.mouse.move(895, 555)
    await p.mouse.up()
    await run(1)
    await shot('terrain')
    await run('resetZoom', 1)
    await run('eva', 1)
    for (const name of ['Nacre', 'Vesper', 'Helion', 'Luma']) {
      await run('crewNext', 1)
      assert.equal(await p.locator('.crewPicker b').textContent(), name)
    }
    await p.keyboard.down('d')
    await p.keyboard.press('Space')
    await run(4)
    await p.keyboard.up('d')
    assert.equal(await p.locator('[data-do=sample]').count(), 0)
    // Jump duration depends on the slope at the landing site.
    for (let i = 0; i < 32 && !(await p.locator('[data-do=sample]').count()); i++) await run(1)
    await run('sample', 1)
    await shot('eva')
    await run('program', 'saveFlight', 'close')
    await p.reload()
    await run('program', 'loadFlight', 'pause')
    assert.equal(await p.locator('.crewPicker b').textContent(), 'Luma')
    assert.equal(await p.locator('[data-do=eva]').count(), 0)
    await p.keyboard.down('a')
    for (let i = 0; i < 40 && !(await p.locator('[data-do=eva]').count()); i++) await run(1)
    await p.keyboard.up('a')
    await run('eva', 'relaunch', 'warp', 32)
    await shot('ascent')
    await run('return', 1)
    await returnFlight(p)
    await shot('entry')
    await run(3)
    await shot('chute')
    await run(84)
    await shot('home')
    await run('program')
    await shot('program')
    assert.equal(await p.locator('.objectives .done').count(), 4)
    await run('close', 'recover', 'restart')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

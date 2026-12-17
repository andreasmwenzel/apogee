import { launchChrome, collectErrors } from './browser-helpers.ts'
import { installFlightDriver } from './flight-driver.ts'
import { profile } from './saved-profile.ts'
import { assemble, returnFlight } from './vehicle.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const mobile = process.argv.includes('--mobile')
const browser = await launchChrome(mobile ? 'canvas' : 'webgl')
try {
  const p = await browser.newPage({
    offline: true,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1120, height: 770 },
  })
  const errors = collectErrors(p, 'page-and-console')
  const run = await installFlightDriver(p, { first: true })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  if (!process.argv.includes('--navigation'))
    await run(
      'build',
      'category-chute',
      'fit-chute-parachute',
      'category-separator',
      'fit-separator-inline-separator',
      'pad',
    )
  const shot = async (name: string) => p.screenshot({ path: '/tmp/mission-' + name + '.jpg', quality: 90 })

  if (!process.argv.includes('--navigation')) {
    await run('build', 'category-utility', 'fit-utility-survey-camera', 'pad')
    assert.equal((await profile(p)).config.mounts.length, 1)
  }
  await run('flightPlan', 'pilot-assist', 'acceptPlan', 'stage', 'warp', 'warp', 'warp', 34)
  if (mobile) {
    // The narrow-screen fallback uses a 2D vehicle and the same Svelte
    // instruments as the 3D view. Check for controls covered by panels.
    async function checkControls() {
      const covered = await p.evaluate(() =>
        Array.from(document.querySelectorAll('#hud button[data-do]'))
          .filter((el) => el instanceof HTMLButtonElement)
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
      if (!(input instanceof HTMLInputElement)) throw Error('Missing prograde input')
      input.value = '100'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.blur()
    })
    await run(1, 'appendNode', 'atAp', 'circularize', 2)
    const predicted = await p.locator('#prediction div').evaluateAll((els) =>
      els.map((el) => {
        if (!el.firstChild?.textContent) throw Error('Missing prediction label')
        return el.textContent.slice(el.firstChild.textContent.length)
      }),
    )
    assert.equal(predicted.length, 3)
    await run('execute', 46)
    const actual = await p.locator('#orbital').innerText()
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
    await run('program', 'saveFlight', 'close', 'visit-meridian', 'economy-meridian', 2)
    assert.ok(await p.locator('[data-do=flyNode]').isEnabled())
    assert.equal(await p.locator('[data-do=warp]').textContent(), '1× ')
    await shot('station')
    await run('flyNode', 2)
    assert.match(await p.locator('#tip').innerText(), /Node T.*Δv/)
    await shot('manual')
    const beforeBurn = await p.locator('#tip').innerText()
    await run('max', 1, 'cut', 1)
    assert.notEqual((await p.locator('#tip').innerText()).split('Δv')[1], beforeBurn.split('Δv')[1])
    assert.ok(await p.locator('[data-do=finishBurn]').isEnabled())
    await run('finishBurn', 'map', 1)
    assert.match(await p.locator('.burnTitle').innerText(), /Maneuver 2/)
    await run(
      'program',
      'loadFlight',
      'restoreFlight',
      'pause',
      'visit-meridian',
      'economy-meridian',
      'execute',
      'pad',
      75,
    )
    await shot('docked')
    assert.match(await p.locator('#phase').innerText(), /Docked/)
    await run('refuel', 'undock', 'program', 'loadFlight', 'restoreFlight', 'pause', 'map')
    await p.selectOption('#world', '3')
    await run(4, 'transfer')
    await shot('route')
    await run('departPlanet', 68)
    await shot('solar')
    await run(100, 'pad', 1)
    await shot('ares')
    assert.match(await p.locator('#phase').innerText(), /Ares/)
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

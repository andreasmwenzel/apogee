import { manualAscent } from './harness/manual-ascent.ts'
import { launchChrome, collectErrors } from './browser-helpers.ts'
import { profile } from './saved-profile.ts'
import { returnFlight } from './vehicle.ts'
import { installFlightDriver } from './flight-driver.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await launchChrome('canvas')
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 800 } })
  const errors = collectErrors(page, 'page')
  const run = await installFlightDriver(page)
  await page.goto(pathToFileURL('dist/Apogee.html').href)
  const lab = async () => (await profile(page)).lab
  await run(2)
  assert.equal(await page.locator('.emptyBay').count(), 1)
  assert.equal(await page.locator('.installed').count(), 0)
  assert.ok(await page.locator('[data-do=paint-2]').isDisabled())
  await run('pad')
  assert.ok(await page.locator('[data-do=stage]').isDisabled())
  await page.keyboard.press('Space')
  await run('fit-pod-scout', 'category-upper', 'fit-upper-wisp')
  await page.reload()
  await run(1)
  assert.equal(await page.locator('.stackParts > div').count(), 2)
  await run(
    'category-engine',
    'fit-engine-kite',
    'category-tank',
    'fit-tank-t-6',
    'category-fins',
    'fit-fins-swept',
    'category-tank',
  )
  await run('discard-2')
  assert.equal(await page.locator('.stackParts > div').count(), 3)
  await run('undo')
  assert.equal(await page.locator('[data-do=fit-tank-t-12]').isDisabled(), true)
  await run('addPack')
  assert.match(await page.locator('.stackParts').innerText(), /Stage parachute/)
  await run('undo', 'category-separator')
  assert.ok(await page.locator('[data-do=fit-separator-inline-separator]').isDisabled())
  await run('discard-1', 'category-tank')
  assert.match(await page.locator('.testStand').innerText(), /14.0 km/)
  await run('fit-tank-t-9')
  assert.match(await page.locator('.testStand').innerText(), /28.1 km/)
  await run('undo', 'pad')
  await page.setViewportSize({ width: 390, height: 844 })
  // Native hit testing on touch-size layouts catches overlays intercepting taps.
  await page.locator('[data-do=fieldTrip]').click({ timeout: 3000, force: true })
  await run(1)
  await page.locator('[data-do=crewNext]').click({ timeout: 3000, force: true })
  await run(1)
  assert.equal(await page.locator('.crewPicker b').textContent(), 'Nacre')
  await page.keyboard.press('Space')
  await run(1)
  assert.equal(await page.locator('[data-do=jump]').isDisabled(), true)
  assert.equal(await page.locator('.crewPicker b').textContent(), 'Nacre')
  await run(2)
  assert.equal(await page.locator('[data-do=jump]').isEnabled(), true)
  assert.match(await page.locator('.evaPrompt').innerText(), /Board rocket/i)
  assert.equal(await page.locator('.evaPrompt [data-do=refillPack]').count(), 0)
  await page.keyboard.press('r')
  await page.keyboard.down('Shift')
  await page.keyboard.press('Space')
  await run(2)
  assert.match(await page.locator('.packMeter').innerText(), /99\.7%/)
  await page.keyboard.up('Shift')
  await run(4)
  await run('refillPack', 'rcs')
  assert.match(await page.locator('.packMeter').innerText(), /100%/)
  await page.keyboard.down('d')
  await run(15)
  await page.keyboard.up('d')
  assert.equal(await page.locator('.evaPrompt [data-do=sample]').isVisible(), true)
  await page.keyboard.press('e')
  await run(1)
  assert.deepEqual((await lab()).earned, ['basalt'])
  await run('endSurvey')
  await page.setViewportSize({ width: 1360, height: 800 })
  await run('fieldTrip', 1)
  assert.match(await page.locator('.evaInfo').innerText(), /1 \/ 5 sites/)
  assert.equal(await page.locator('.walkPad').isVisible(), false)
  assert.equal(await page.locator('[data-do=jump]').isVisible(), false)
  await page.keyboard.press('b')
  await run(1, 'flightPlan', 'rehearse')
  assert.match(await page.locator('.planGrid').innerText(), /Apogee/)
  await run('acceptPlan', 'stage', 'warp', 'warp', 'warp', 7)
  assert.equal((await lab()).balance, 10)
  await run(
    'program',
    'unlock',
    'close',
    'tracking',
    'spaceCenter',
    'build',
    'paint-2',
    'category-upper',
    'fit-upper-wisp',
    'category-chute',
    'fit-chute-parachute',
    'category-separator',
    'fit-separator-inline-separator',
    'fit-separator-inline-separator',
    'pad',
    'stage',
    'warp',
    'warp',
    'warp',
    6,
    'stage',
    12,
  )
  assert.equal((await lab()).balance, 5)
  await returnFlight(page, true)
  await run(100, 'eva', 3, 'eva', 'recover')
  assert.equal((await lab()).balance, 15)
  await run('restart', 'build', 'category-tank')
  assert.equal((await lab()).level, 2)
  assert.equal((await profile(page)).config.paint, 2)
  assert.ok(await page.locator('[data-do=paint-2]').isEnabled())
  await run(
    'fit-tank-t-12',
    'category-utility',
    'fit-utility-survey-camera',
    'pad',
    'stage',
    'warp',
    'warp',
    'warp',
    12,
    'stage',
    20,
  )
  assert.ok((await lab()).earned.includes('space'))
  await run('program', 'unlock', 'close', 'tracking', 'spaceCenter')
  await page.reload()
  assert.equal((await lab()).level, 3)
  await run('flightPlan', 'storeDesign', 'acceptPlan', 'program', 'sandbox', 'close')
  assert.equal(await page.locator('.emptyBay').count(), 1)
  await run('flightPlan', 'recall-0', 'pilot-assist', 'storeDesign', 'acceptPlan')
  await run('program', 'career', 'close')
  assert.equal(await page.locator('body').getAttribute('data-view'), 'pad')
  await run('flightPlan', 'recall-0', 'toWorkshop', 'category-tank')
  assert.equal((await profile(page)).pilot, 'manual')
  assert.ok(await page.locator('[data-do=fit-tank-t-12].installed').count())
  await run(
    'fit-tank-t-24',
    'category-engine',
    'fit-engine-kestrel',
    'category-upper',
    'fit-upper-vela',
    'category-boost',
    'fit-boost-spark-8',
    'category-separator',
    'fit-separator-radial-separator',
    'category-utility',
    'fit-utility-relay-dish',
    'pad',
    'flightPlan',
  )
  assert.equal(await page.locator('[data-do^=pilot-]').count(), 0)
  await run('acceptPlan', 'stage')
  await manualAscent(page)
  await run('director')
  assert.equal(await page.locator('[data-do=auto]').count(), 0)
  assert.ok((await lab()).earned.includes('relay'))
  await run('program', 'unlock', 'close')
  assert.equal((await lab()).level, 4)
  await run(
    'tracking',
    'spaceCenter',
    'build',
    'category-tank',
    'fit-tank-t-64',
    'category-engine',
    'fit-engine-vector',
    'category-upper',
    'fit-upper-meridian',
    'category-boost',
    'fit-boost-twin-18',
    'pad',
    'stage',
  )
  await manualAscent(page)
  await run('director', 'moons', 'transfer', 'depart', 85, 'pad', 1)
  assert.ok((await lab()).earned.includes('selene'))
  assert.equal((await lab()).balance, 40)
  await run('program', 'unlock', 'close', 'land', 86, 'eva', 'sample', 1, 'eva', 'relaunch')
  await manualAscent(page)
  await run('return', 1)
  await returnFlight(page)
  await run(84)
  assert.ok((await lab()).earned.includes('return'))
  await run(
    'recover',
    'researchAfterFlight',
    'unlock',
    'close',
    'flightPlan',
    'height-1',
    'acceptPlan',
    'stage',
  )
  await manualAscent(page)
  await run('map')
  await page.selectOption('#world', '3')
  await run(4, 'transfer', 'departPlanet', 168, 'pad', 1)
  assert.ok((await lab()).earned.includes('planet'))
  await run('program', 'unlock', 'close')
  assert.equal((await lab()).level, 7)
  assert.deepEqual(errors, [])
  console.log('Career complete from Terra fieldwork through orbital assembly, lunar sample return and Ares')
} finally {
  await browser.close()
}

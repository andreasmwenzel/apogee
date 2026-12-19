import { required } from '../src/required.ts'
import { dist } from '../src/ui/components/model.ts'
import { rehearse } from '../src/vehicle/rehearsal.ts'
import { measure, system } from '../src/flight/sim.ts'
import { loadFlight } from './harness/load-flight.ts'
import { parkingOrbit, lunarDescent } from './harness/orbits.ts'
import { manualAscent } from './harness/manual-ascent.ts'
import { launchChrome, collectErrors } from './browser-helpers.ts'
import { profile } from './saved-profile.ts'
import { boosterPair, returnFlight } from './vehicle.ts'
import { installFlightDriver } from './flight-driver.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
function twoStages(upper: string, tank: string, engine: string, relay = false) {
  return [
    'defaults',
    'fit-pod-scout',
    'category-chute',
    'fit-chute-parachute',
    'category-separator',
    'fit-separator-inline-separator',
    'category-tank',
    'fit-tank-' + upper,
    'category-engine',
    'fit-engine-' + upper,
    // Quick-fit uses the last tank. Keep the relay on the stage that reaches orbit.
    ...(relay ? ['category-utility', 'fit-utility-relay-dish'] : []),
    'category-separator',
    'fit-separator-inline-separator',
    'category-tank',
    'fit-tank-' + tank,
    'category-engine',
    'fit-engine-' + engine,
    // The tier-three relay flight trades the fins for payload mass.
    ...(relay ? [] : ['category-fins', 'fit-fins-swept']),
    'paint-2',
  ]
}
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
  await run('.buildBottom [data-do=pad]', 1)
  assert.equal(await page.locator('.stageNext').innerText(), 'Empty bay')
  assert.ok(await page.locator('[data-do=stage]').isDisabled())
  await page.keyboard.press('Space')
  assert.equal(await page.locator('body').getAttribute('data-view'), 'pad')
  await run('build', 'fit-pod-scout', 'category-tank', 'fit-tank-wisp')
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
  await run('discard-1')
  assert.equal(await page.locator('.stackParts > div').count(), 2)
  await run('undo')
  assert.equal(await page.locator('[data-do=fit-tank-t-12]').isDisabled(), true)
  await run('addPack')
  assert.match(await page.locator('.stackParts').innerText(), /Stage parachute/)
  await run('undo', 'category-separator')
  assert.ok(await page.locator('[data-do=fit-separator-inline-separator]').isDisabled())
  await run('category-tank')
  const apogee = page.locator('.testStand strong')
  const checkStand = async () => {
    const { site, config } = await profile(page)
    const expected = dist(required(rehearse(system(), site, config).ap))
    assert.equal(await apogee.innerText(), expected)
    return expected
  }
  const original = await checkStand()
  await run('fit-tank-t-9')
  assert.notEqual(await checkStand(), original)
  await run('undo')
  assert.equal(await apogee.innerText(), original)
  await run('pad')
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
  assert.doesNotMatch(await page.locator('.packMeter').innerText(), /100%/)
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
  // Physics warp tops out at 4×, so ascents take 6.25 times the old 25× frames.
  await run('acceptPlan', 'stage', 'warp', 'warp', 'warp', 44)
  assert.equal((await lab()).balance, 10)
  await run(
    'program',
    'unlock',
    'close',
    800,
    'restart',
    'build',
    ...twoStages('wisp', 't-6', 'kite'),
    'pad',
    'stage',
    'warp',
    'warp',
    'warp',
    38,
    'stage',
    75,
  )
  assert.equal((await lab()).balance, 5)
  await returnFlight(page)
  // Parachute descents run at 4× physics warp instead of 25×.
  await run(625, 'eva', 3, 'eva', 'recover')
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
    75,
    'stage',
    125,
  )
  assert.ok((await lab()).earned.includes('space'))
  await run('program', 'unlock', 'close', 1600, 'restart', 'program', 'syncSystem')
  await page.getByText('System saved', { exact: true }).waitFor({ state: 'attached' })
  await page.reload()
  // Initialize the animation clock before the first timed steering input.
  await run(1)
  assert.equal((await lab()).level, 3)
  await run('flightPlan', 'storeDesign', 'acceptPlan', 'program', 'sandbox', 'close')
  assert.equal(await page.locator('.emptyBay').count(), 1)
  await run('flightPlan', 'recall-0', 'storeDesign', 'acceptPlan')
  await run('program', 'career', 'close')
  assert.equal(await page.locator('body').getAttribute('data-view'), 'pad')
  await run('flightPlan', 'recall-0', 'toWorkshop', 'category-tank')
  assert.ok(await page.locator('[data-do=fit-tank-t-12].installed').count())
  await run(
    ...twoStages('vela', 't-24', 'kestrel', true),
    ...boosterPair('spark-8'),
    'category-separator',
    'fit-separator-radial-separator',
    'category-utility',
    'fit-utility-survey-camera',
    'pad',
    'flightPlan',
  )
  assert.equal(await page.locator('[data-do^=pilot-]').count(), 0)
  await run('acceptPlan', 'stage')
  await manualAscent(page)
  await run('map', 'maneuver')
  assert.equal(await page.locator('[data-do=execute]').count(), 0)
  await run('removeNode', 'pad')
  assert.ok((await lab()).earned.includes('relay'))
  await run('program', 'unlock', 'close')
  assert.equal((await lab()).level, 4)
  await run(
    'tracking',
    'spaceCenter',
    'build',
    ...twoStages('meridian', 't-64', 'vector'),
    ...boosterPair('twin-18'),
    'category-utility',
    'fit-utility-survey-camera',
    'fit-utility-relay-dish',
    'category-separator',
    'fit-separator-radial-separator',
    'pad',
    'stage',
  )
  await manualAscent(page)
  // Isolate the late science gates at arrival, surface sampling and reentry.
  const config = (await profile(page)).config
  const arrival = async (body: number) => {
    const session = parkingOrbit(config)
    const f = required(session.state.f)
    f.b = f.bodies[body]
    f.y = f.b.R + f.b.H + 30000
    f.x = 0
    f.vx = measure(f).circular
    f.vy = 0
    f.orbit = false
    f.testFlight = { earned: [], separations: [] }
    await loadFlight(page, session)
    await run(1)
  }
  await arrival(6)
  assert.ok((await lab()).earned.includes('selene'))
  await run('program', 'unlock', 'close')
  assert.equal((await lab()).level, 5)
  const descent = lunarDescent(config)
  Object.assign(required(descent.state.f), { origin: 2, testFlight: { earned: [], separations: [] } })
  await loadFlight(page, descent)
  // Let the landing gear settle before starting the surface mission.
  for (let i = 0; i < 40 && !(await page.locator('[data-do=eva]').count()); i++) await run(1)
  await run('eva', 'sample', 1, 'eva')
  assert.ok((await lab()).earned.includes('sample'))
  const home = parkingOrbit(config)
  const f = required(home.state.f)
  f.samples = [6]
  f.testFlight = { earned: [], separations: [] }
  f.vx -= 50
  await loadFlight(page, home)
  await run(1)
  await returnFlight(page)
  // Parachute descents run at 4× physics warp instead of 25×.
  await run(525)
  assert.ok((await lab()).earned.includes('return'))
  await run('recover', 'researchAfterFlight', 'unlock', 'close')
  assert.equal((await lab()).level, 6)
  await arrival(3)
  assert.ok((await lab()).earned.includes('planet'))
  await run('program', 'unlock', 'close', 'map', 'maneuver')
  assert.equal((await lab()).level, 7)
  assert.equal(await page.locator('[data-do=execute]').count(), 1)
  assert.deepEqual(errors, [])
  console.log('Manual Career ascent and science gates through Heavy lift')
} finally {
  await browser.close()
}

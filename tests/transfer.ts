import assert from 'node:assert/strict'
import { position } from '../src/flight/sim.ts'
import { required } from '../src/required.ts'
import { launchChrome } from './browser-helpers.ts'
import { openFlightView } from './vehicle.ts'
import { loadFlight } from './harness/load-flight.ts'
import { parkingOrbit } from './harness/orbits.ts'

const browser = await launchChrome('webgl')
try {
  const { page, errors, play } = await openFlightView(browser, 'reduce')
  const session = parkingOrbit()
  const f = required(session.state.f)
  const moon = f.bodies[6]
  const p = position(moon, f.t)
  Object.assign(f, { x: p.x + moon.soi + 100, y: p.y, vx: p.vx - 200, vy: p.vy, orbit: false })
  await loadFlight(page, session)
  await play(250)
  assert.match(await page.locator('#phase').innerText(), /Terra/)
  await play(250, 250, 250)
  assert.match(await page.locator('#phase').innerText(), /Selene/)
  assert.equal(await page.locator('#percent').innerText(), '0%')
  assert.equal(await page.locator('[data-do=land],[data-do=return]').count(), 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

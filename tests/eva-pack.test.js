import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.js'
import { defaults, G0 } from '../src/flight/sim.js'
import { handoff } from '../src/campaign/handoff.js'
import {
  nearbyActions,
  packAcceleration,
  packCapacity,
  packDryMass,
  packIsp,
  packThrust,
  packFuel,
} from '../src/flight/eva.js'

function pilot(moon = false) {
  const checkpoint =
    moon && handoff(2, { score: 90, touchdown: { x: 2, vx: 0, vy: -1, remaining: 0.9, time: 12 } }, defaults)
  const session = createSession(checkpoint ? { checkpoint } : {})
  const send = (type, value) => session.dispatch({ type, value })
  if (!moon) send('fieldTrip', { config: defaults })
  const f = session.state.f
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) session.tick()
  }
  return { session, f, w: f.walk, send, tick }
}
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

const exhaust = packIsp * G0
const flow = packThrust / exhaust
const dv = (seconds, fuel = packCapacity) =>
  exhaust * Math.log((packDryMass + fuel) / (packDryMass + fuel - flow * seconds))

test('Terra requires a jump, and a burn can extend it without cancelling gravity', () => {
  const { w, f, send, tick } = pilot()
  assert.equal(send('lift', 1), false)
  send('rcs')
  send('lift', 1)
  tick(20)
  assert.equal(w.jump, undefined)
  assert.equal(w.propellant, packCapacity)
  send('jump')
  tick(30)
  close(w.jump.velocity, 3.4 + dv(0.5) - 0.5 * f.b.gravity)
  close(w.propellant, packCapacity - flow * 0.5)
  assert.equal(send('refillPack'), false)
  send('lift', 0)
  tick(36)
  assert.equal(w.jump, undefined)
  assert.ok(send('refillPack'))
  close(w.propellant, packCapacity)
  assert.equal(send('refillPack'), false)
})

test('Selene allows vertical liftoff, coasting, reverse thrust and checkpoint continuation', () => {
  const { session, w, send, tick, f } = pilot(true)
  send('rcs')
  send('lift', 1)
  tick(60)
  assert.ok(
    w.jump.height > 0.5 * (3.2 - f.b.gravity) && w.jump.height < 0.5 * (packAcceleration(w) - f.b.gravity),
  )
  close(w.jump.velocity, dv(1) - f.b.gravity)
  send('steer', 1)
  tick(15)
  close(w.jump.vx, dv(0.5, packCapacity - flow) / 2)
  const copy = createSession({ checkpoint: JSON.parse(JSON.stringify(session.snapshot())) })
  tick(15)
  for (let i = 0; i < 15; i++) copy.tick()
  assert.deepEqual(copy.state.f.walk, w)
  send('lift', 0)
  send('steer', 0)
  const fuel = w.propellant
  const start = w.x
  tick(15)
  close(w.x - start, (dv(1, packCapacity - flow) / 2) * 0.25)
  close(w.propellant, fuel)
  send('steer', -1)
  send('lift', -1)
  const vertical = w.jump.velocity
  tick(30)
  const residual = (dv(1, packCapacity - flow) - dv(1, fuel)) / 2
  assert.ok(residual < 0)
  close(w.jump.vx, residual)
  close(w.jump.velocity, vertical - dv(1, fuel) / 2 - 0.5 * f.b.gravity)
  send('rcs')
  tick(10)
  close(w.jump.vx, residual)
  assert.equal(w.jump.jet, undefined)
})

test('the last partial impulse empties the pack, then inputs cannot steer or refill away from camp', () => {
  const { f, w, send, tick } = pilot()
  w.x = 12
  w.propellant = flow / 120
  const impulse = exhaust * Math.log1p(w.propellant / packDryMass)
  send('rcs')
  send('jump')
  send('steer', 1)
  tick()
  close(w.jump.vx, impulse)
  assert.equal(w.propellant, 0)
  assert.equal(w.rcs, false)
  assert.equal(send('rcs'), false)
  send('steer', -1)
  tick(15)
  close(w.jump.vx, impulse)
  send('steer', 0)
  tick(60)
  assert.equal(send('refillPack'), false)
  assert.deepEqual(nearbyActions(f), [])
})
test('boarding is a nearby action and restores the pack, independent of ship propellant', () => {
  const { f, w, send, tick } = pilot(true)
  const fuel = f.stages.map((t) => t.fuel)
  w.propellant = 4
  w.x = 10
  assert.equal(send('eva'), false)
  w.x = 3
  assert.ok(send('eva'))
  assert.ok(send('eva'))
  assert.equal(f.walk.propellant, packCapacity)
  assert.equal(f.walk.rcs, false)
  send('rcs')
  send('lift', 1)
  tick(10)
  send('pause', true)
  const remaining = f.walk.propellant
  tick(10)
  assert.equal(send('lift', 1), false)
  send('pause', false)
  tick(5)
  close(f.walk.propellant, remaining)
  assert.deepEqual(
    f.stages.map((t) => t.fuel),
    fuel,
  )
})

test('a single-axis burn delivers the full rocket-equation budget and preserves old save fractions', () => {
  const { w, f, send, tick } = pilot(true)
  close(packFuel({ fuel: 12 }), packCapacity / 2)
  close(packAcceleration(w), 3.2)
  send('rcs')
  send('lift', 1)
  const frames = Math.ceil((packCapacity / flow) * 60)
  assert.ok(frames > 160 * 60 && frames < 170 * 60)
  tick(frames)
  const delta = w.jump.velocity + (f.b.gravity * frames) / 60
  assert.ok(delta > 595 && delta < 605)
  close(delta, exhaust * Math.log1p(packCapacity / packDryMass))
  assert.equal(w.propellant, 0)
  assert.equal(w.rcs, false)
})

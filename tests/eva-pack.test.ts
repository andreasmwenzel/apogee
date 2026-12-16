import { required } from '../src/required.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { defaults, G0 } from '../src/flight/sim.ts'
import { handoff } from '../src/campaign/handoff.ts'
import {
  nearbyActions,
  packAcceleration,
  packCapacity,
  packDryMass,
  packIsp,
  packThrust,
  packFuel,
  type Walk,
} from '../src/flight/eva.ts'

function pilot(moon = false) {
  const checkpoint =
    moon && handoff(2, { score: 90, touchdown: { x: 2, vx: 0, vy: -1, remaining: 0.9, time: 12 } }, defaults)
  const session = createSession(checkpoint ? { checkpoint } : {})
  const send = (type: string, value?: unknown) => session.dispatch({ type, value })
  if (!moon) send('fieldTrip', { config: defaults })
  const f = required(session.state.f)
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) session.tick()
  }
  return { session, f, w: required(f.walk), send, tick }
}
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

const jump = (walk: Walk) => required(walk.jump, 'Expected an active EVA jump')
const exhaust = packIsp * G0
const flow = packThrust / exhaust
const dv = (seconds: number, fuel = packCapacity) =>
  exhaust * Math.log((packDryMass + fuel) / (packDryMass + fuel - flow * seconds))

await test('Terra requires a jump, and a burn can extend it without cancelling gravity', () => {
  const { w, f, send, tick } = pilot()
  assert.equal(send('lift', 1), false)
  send('rcs')
  send('lift', 1)
  tick(20)
  assert.equal(w.jump, undefined)
  assert.equal(w.propellant, packCapacity)
  send('jump')
  tick(30)
  close(jump(w).velocity, 3.4 + dv(0.5) - 0.5 * f.b.gravity)
  close(w.propellant, packCapacity - flow * 0.5)
  assert.equal(send('refillPack'), false)
  send('lift', 0)
  tick(36)
  assert.equal(w.jump, undefined)
  assert.ok(send('refillPack'))
  close(w.propellant, packCapacity)
  assert.equal(send('refillPack'), false)
})

await test('Selene allows vertical liftoff, coasting, reverse thrust and checkpoint continuation', () => {
  const { session, w, send, tick, f } = pilot(true)
  send('rcs')
  send('lift', 1)
  tick(60)
  assert.ok(
    jump(w).height > 0.5 * (3.2 - f.b.gravity) && jump(w).height < 0.5 * (packAcceleration(w) - f.b.gravity),
  )
  close(jump(w).velocity, dv(1) - f.b.gravity)
  send('steer', 1)
  tick(15)
  close(jump(w).vx, dv(0.5, packCapacity - flow) / 2)
  const checkpoint: unknown = JSON.parse(JSON.stringify(session.snapshot()))
  assert.ok(isCheckpoint(checkpoint))
  const copy = createSession({ checkpoint })
  tick(15)
  for (let i = 0; i < 15; i++) copy.tick()
  assert.deepEqual(required(copy.state.f).walk, w)
  send('lift', 0)
  send('steer', 0)
  const fuel = w.propellant
  const start = w.x
  tick(15)
  close(w.x - start, (dv(1, packCapacity - flow) / 2) * 0.25)
  close(w.propellant, fuel)
  send('steer', -1)
  send('lift', -1)
  const vertical = jump(w).velocity
  tick(30)
  const residual = (dv(1, packCapacity - flow) - dv(1, fuel)) / 2
  assert.ok(residual < 0)
  close(jump(w).vx, residual)
  close(jump(w).velocity, vertical - dv(1, fuel) / 2 - 0.5 * f.b.gravity)
  send('rcs')
  tick(10)
  close(jump(w).vx, residual)
  assert.equal(jump(w).jet, undefined)
})

await test('the last partial impulse empties the pack, then inputs cannot steer or refill away from camp', () => {
  const { f, w, send, tick } = pilot()
  w.x = 12
  w.propellant = flow / 120
  const impulse = exhaust * Math.log1p(w.propellant / packDryMass)
  send('rcs')
  send('jump')
  send('steer', 1)
  tick()
  close(jump(w).vx, impulse)
  assert.equal(w.propellant, 0)
  assert.equal(w.rcs, false)
  assert.equal(send('rcs'), false)
  send('steer', -1)
  tick(15)
  close(jump(w).vx, impulse)
  send('steer', 0)
  tick(60)
  assert.equal(send('refillPack'), false)
  assert.deepEqual(nearbyActions(f), [])
})
await test('boarding is a nearby action and restores the pack, independent of ship propellant', () => {
  const { f, w, send, tick } = pilot(true)
  const fuel = f.stages.map((t) => t.fuel)
  w.propellant = 4
  w.x = 10
  assert.equal(send('eva'), false)
  w.x = 3
  assert.ok(send('eva'))
  assert.ok(send('eva'))
  const restored = required(f.walk)
  assert.equal(restored.propellant, packCapacity)
  assert.equal(restored.rcs, false)
  send('rcs')
  send('lift', 1)
  tick(10)
  send('pause', true)
  const remaining = restored.propellant
  tick(10)
  assert.equal(send('lift', 1), false)
  send('pause', false)
  tick(5)
  close(restored.propellant, remaining)
  assert.deepEqual(
    f.stages.map((t) => t.fuel),
    fuel,
  )
})

await test('a single-axis burn delivers the full rocket-equation budget and preserves old save fractions', () => {
  const { w, f, send, tick } = pilot(true)
  close(packFuel({ fuel: 12 }), packCapacity / 2)
  close(packAcceleration(w), 3.2)
  send('rcs')
  send('lift', 1)
  const frames = Math.ceil((packCapacity / flow) * 60)
  assert.ok(frames > 160 * 60 && frames < 170 * 60)
  tick(frames)
  const delta = jump(w).velocity + (f.b.gravity * frames) / 60
  assert.ok(delta > 595 && delta < 605)
  close(delta, exhaust * Math.log1p(packCapacity / packDryMass))
  assert.equal(w.propellant, 0)
  assert.equal(w.rcs, false)
})

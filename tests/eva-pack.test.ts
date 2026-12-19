import { required } from '../src/required.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { defaults, G0 } from '../src/flight/sim.ts'
import { handoff } from '../src/campaign/handoff.ts'
import { nearbyActions, packCapacity, packIsp, packThrust, type Walk } from '../src/flight/eva.ts'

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
const flow = packThrust / (packIsp * G0)

await test('Terra requires a jump, and a burn can extend it without cancelling gravity', () => {
  const { w, send, tick } = pilot()
  assert.equal(send('lift', 1), false)
  send('rcs')
  send('lift', 1)
  tick(20)
  assert.equal(w.jump, undefined)
  assert.equal(w.propellant, packCapacity)
  send('jump')
  tick(30)
  assert.ok(jump(w).velocity > 0)
  assert.ok(w.propellant < packCapacity)
  assert.equal(send('refillPack'), false)
  send('lift', 0)
  tick(36)
  assert.equal(w.jump, undefined)
  assert.ok(send('refillPack'))
  close(w.propellant, packCapacity)
  assert.equal(send('refillPack'), false)
})

await test('Selene allows vertical liftoff, coasting, reverse thrust and checkpoint continuation', () => {
  const { session, w, send, tick } = pilot(true)
  send('rcs')
  send('lift', 1)
  tick(60)
  assert.ok(jump(w).height > 0 && jump(w).velocity > 0)
  send('steer', 1)
  tick(15)
  assert.ok(jump(w).vx > 0)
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
  const drift = jump(w).vx
  tick(15)
  assert.ok(w.x > start)
  close(jump(w).vx, drift)
  close(w.propellant, fuel)
  send('steer', -1)
  send('lift', -1)
  const vertical = jump(w).velocity
  tick(30)
  const residual = jump(w).vx
  assert.ok(residual < 0)
  assert.ok(jump(w).velocity < vertical)
  assert.ok(w.propellant < fuel)
  send('rcs')
  tick(10)
  close(jump(w).vx, residual)
  assert.equal(jump(w).jet, undefined)
})

await test('the last partial impulse empties the pack, then inputs cannot steer or refill away from camp', () => {
  const { f, w, send, tick } = pilot()
  w.x = 12
  w.propellant = flow / 120
  send('rcs')
  send('jump')
  send('steer', 1)
  tick()
  const impulse = jump(w).vx
  assert.ok(impulse > 0)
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

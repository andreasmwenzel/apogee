import assert from 'node:assert/strict'
import test from 'node:test'
import { createSession, type Session } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { massProperties } from '../src/flight/mass.ts'
import { canRelaunch } from '../src/flight/expedition.ts'
import { required } from '../src/required.ts'
import { chamber, trials, step } from './harness/chamber/model.ts'
import { descent } from './harness/chamber/flight.ts'
function finish(s: Session) {
  const f = required(s.state.f)
  for (let i = 0; i < 3600 && !f.end && !f.landed; i++) s.tick()
  assert.ok(f.landed || f.end)
  return f
}
await test('compiled lander keeps flight mass, center and pitch inertia across fills', () => {
  for (const fill of [0, 20, 75, 100]) {
    const mass = massProperties(required(descent(2, 0, 2, fill).state.f))
    const w = chamber({ ...trials['Pad landing'], fuel: fill })
    assert.equal(w.bodies[0].mass, mass.mass)
    assert.ok(Math.abs(w.bodies[0].inertia - mass.pitch) < 1e-8)
    assert.ok(Math.abs(w.stance.height - mass.length - mass.y) < 1e-10)
  }
})
await test('live gear skids on Nix, restores mid-slide and reports exactly one landing', () => {
  const s = descent(5, 3)
  for (let i = 0; i < 90; i++) s.tick()
  const f = required(s.state.f)
  assert.ok(f.landing && f.landing.legs.travel > 1 && !f.landed)
  assert.equal(s.dispatch({ type: 'stage' }), false)
  const snapshot: unknown = JSON.parse(JSON.stringify(s.snapshot()))
  assert.ok(isCheckpoint(snapshot))
  const copy = createSession({ checkpoint: snapshot })
  let count = 0
  s.subscribe((event) => {
    if (event.type === 'landed') count++
  })
  const landed = finish(s)
  finish(copy)
  assert.equal(count, 1)
  assert.deepEqual(s.snapshot(), copy.snapshot())
  assert.equal(landed.touchdown?.outcome, 'Settled')
  assert.ok(required(landed.touchdown?.legs).travel > 10)
  assert.ok(canRelaunch(landed))
  assert.ok(s.dispatch({ type: 'relaunch', value: false }))
  s.tick()
  assert.ok(!landed.landed && !landed.landing && landed.thrust)
})
await test('a tip blocks relaunch and a hard stop passes the residual shock into the live hull', () => {
  const gentle = finish(descent(2, 3))
  assert.equal(gentle.touchdown?.outcome, 'Settled')
  assert.ok(required(gentle.touchdown?.legs).travel < 1)
  const tip = finish(descent(6, 3))
  assert.equal(tip.touchdown?.outcome, 'Tipped')
  assert.ok(tip.gearBroken && !canRelaunch(tip))
  const hard = descent(2, 0, 26)
  const design = structuredClone(hard.state.f?.config)
  const f = finish(hard)
  assert.equal(f.touchdown?.outcome, 'Bottomed out')
  assert.deepEqual(
    f.touchdown?.damage?.map((d) => d.name),
    ['Landing gear', 'Swift', 'T-12'],
  )
  assert.deepEqual(f.config, design)
  assert.ok(f.capsule)
  assert.ok(isCheckpoint(hard.snapshot()))
})
await test('compiled upper tank intercepts the old six metre near miss, while ten metres clears it', () => {
  for (const offset of [6, 10]) {
    const w = chamber({ ...trials['Direct hit'], offset, drift: 40 })
    for (let i = 0; i < 100; i++) step(w)
    assert.equal(w.hits.length > 0, offset === 6)
  }
})

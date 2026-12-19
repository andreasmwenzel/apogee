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

await test('a powered lander can lift out of a skid, while an empty one cannot bypass contact', () => {
  for (const fill of [0, 20]) {
    const s = descent(5, 3, 2, fill)
    const f = required(s.state.f)
    for (let i = 0; i < 120; i++) s.tick()
    assert.ok(f.landing)
    const before = f.stages[0].fuel
    assert.equal(s.dispatch({ type: 'throttle', value: 1 }), !!fill)
    s.tick()
    if (fill) assert.ok(!f.landing && f.stages[0].fuel < before && f.thrust)
    else assert.ok(f.landing && !f.thrust)
  }
})

await test('increasing the same side strike overloads successive joints', () => {
  let previous = 0
  for (const drift of [3, 10, 22, 35]) {
    const w = chamber({ ...trials.Rupture, drift })
    for (let i = 0; i < 1200; i++) step(w)
    const breaks = w.hits.filter((h) => h.cut).length
    assert.ok(breaks >= previous)
    assert.equal(drift === 3, breaks === 0)
    assert.equal(w.bodies.length, 2 + breaks)
    assert.equal(w.peak.ratio > 1, breaks > 0)
    assert.ok(w.peak.shear > w.peak.axial)
    previous = breaks
  }
  assert.ok(previous > 1)
})

await test('per-foot shear responds to traction and never to opposed internal friction alone', () => {
  function drop(name: string) {
    const w = chamber(trials[name])
    while (w.tick < 2880 && !w.result) step(w)
    return w
  }
  const pad = drop('Side load'),
    ice = chamber({ ...trials['Side load'], surface: 'Ice' })
  for (let i = 0; i < 2880; i++) step(ice)
  assert.equal(pad.result, 'Side load')
  assert.ok(pad.compression < 0.65)
  assert.ok(ice.gear && ice.legs.shear < pad.legs.shear / 10)
  assert.ok(drop('Hard drop').legs.shear < 0.1)
})
await test('physical warp on a skid agrees with the same number of real time steps', () => {
  const s = descent(5, 3)
  for (let i = 0; i < 60; i++) s.tick()
  const other = createSession({ checkpoint: s.snapshot() })
  assert.ok(s.dispatch({ type: 'warp', value: 4 }))
  assert.equal(s.state.warp, 4)
  for (let i = 0; i < 60; i++) s.tick()
  for (let i = 0; i < 240; i++) other.tick()
  assert.deepEqual(s.snapshot().flight, other.snapshot().flight)
  assert.ok(s.dispatch({ type: 'warp', value: 1000 }))
  assert.equal(s.state.warp, 1)
})
await test('a low foot touches before the base and a large cross-plane tilt uses hull contact', () => {
  const s = descent(6, 0)
  const f = required(s.state.f)
  f.pitch = 0.2
  while (!f.landing && !f.landed && f.t < 2) s.tick()
  assert.ok(f.landing && Math.hypot(f.x, f.y, f.z) > f.b.R + 0.1)
  const cross = descent(6, 1)
  const c = required(cross.state.f)
  c.pitch = 0.5
  c.yaw = Math.PI / 2
  finish(cross)
  assert.ok(c.gearBroken && !c.touchdown?.legs)
})

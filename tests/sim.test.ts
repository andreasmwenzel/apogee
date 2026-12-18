import { parkingOrbit } from './harness/orbits.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { system, defaults, build, stats, stage, step, start, measure } from '../src/flight/sim.ts'
import { planets } from '../src/world/system.ts'
import { G0 } from '../src/flight/orbital-math.ts'
await test('worlds use SI units and link to their configured parents', () => {
  const bodies = system()
  assert.equal(bodies.length, planets.length)
  for (const p of planets) {
    const b = bodies[p.id]
    assert.equal(b.R, p.r * 1000)
    assert.equal(b.gravity, p.g * G0)
    assert.equal(b.D, p.d * 1000)
    assert.deepEqual(
      b.children.map((child) => child.id),
      planets.filter((child) => child.parent === p.id).map((child) => child.id),
    )
  }
})
await test('every solid world leaves steering, throttle and spent stages to the pilot', () => {
  for (const b of system()) {
    if (!b.id || b.id === 4) continue
    const f = start(system(), b.id, defaults)
    const n = f.stages.length
    f.stages[0].fuel = 0
    f.throttle = 0.5
    f.y += 5000
    for (let i = 0; i < 120; i++) step(f, 1 / 60)
    assert.equal(f.stages.length, n)
    assert.equal(f.throttle, 0.5)
    assert.ok(Math.abs(f.pitch) < 0.001)
  }
})
await test('vertical flight has a finite coast altitude, drag, and propellant loss', () => {
  const f = start(system(), 2, defaults, false)
  for (let i = 0; i < 600; i++) step(f, 1 / 60)
  const m = measure(f)
  assert.ok(Number.isFinite(m.ap) && m.ap > m.alt && m.alt > 0)
  assert.ok(f.drag > 0 && stats(f.stages).mass < stats(build(defaults)).mass)
  assert.ok(f.stages.slice(0, 2).every((s) => s.fuel < s.full))
  f.throttle = 0
  for (let i = 0; i < 3000; i++) step(f, 1 / 60)
  assert.equal(f.end, 'Impact')
})
await test('staging discards mass and protects the last stage', () => {
  const f = start(system(), 2, defaults)
  const initial = stats(f.stages).mass
  stage(f)
  assert.equal(f.stages.length, 2)
  assert.ok(stats(f.stages).mass < initial)
  stage(f)
  stage(f)
  assert.equal(f.stages.length, 1)
})
await test('lift changes cross-range velocity and vanishes in vacuum', () => {
  const vx = (id: number, fins: number, bank = Math.PI / 2) => {
    const f = start(system(), id, { ...defaults, fins }, false)
    // Roll the stock left/right pair to expose its faces to pitch flow.
    f.bank = bank
    f.y += 123
    f.vy = 100
    f.pitch = 0.2
    f.throttle = 0
    step(f, 0.01)
    return f.vx
  }
  assert.ok(vx(2, 2) > vx(2, 0))
  assert.ok(vx(2, 2) > vx(2, 2, 0))
  assert.equal(vx(6, 2), vx(6, 0))
})
await test('coasting through multiple periods preserves the apsides', () => {
  const f = parkingOrbit().state.f
  assert.ok(f)
  const before = measure(f)
  for (let i = 0; i < 25000; i++) step(f, 0.5)
  assert.ok(Math.abs(measure(f).ap - before.ap) < 2)
  assert.ok(Math.abs(measure(f).pe - before.pe) < 2)
})
await test('there is no flight command to hand off piloting', () => {
  const s = parkingOrbit()
  const before = s.snapshot()
  for (const type of ['pilot', 'land', 'return', 'route', 'transfer', 'abort']) {
    assert.equal(s.dispatch({ type, value: 6 }), false)
  }
  assert.deepEqual(s.snapshot(), before)
})

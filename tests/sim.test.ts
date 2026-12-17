import { transferStep } from '../src/flight/moon-transfer.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { system, defaults, build, stats, stage, step, start, measure } from '../src/flight/sim.ts'
function assisted(scale = 1, id = 2) {
  const f = start(system(scale), id, defaults)
  for (let i = 0; i < 60 * 500 && f.auto && !f.end; i++) step(f, 1 / 60)
  assert.ok(!f.end && f.orbit && !f.auto, f.b.name + ' failed at ' + scale)
  assert.ok(measure(f).pe > f.b.H)
  return f
}
await test('system layout and constant density scale', () => {
  const a = system(),
    b = system(1.25)
  assert.equal(a[0].children.length, 5)
  assert.equal(a[2].children.length, 3)
  assert.equal(a.length, 14)
  assert.equal(b[2].gravity, a[2].gravity * 1.25)
  assert.equal(b[2].R, a[2].R * 1.25)
})
await test('orbital ascent from every solid world at each scale', () => {
  for (const scale of [0.65, 1, 1.25])
    for (const b of system(scale)) if (b.id && b.id !== 4) assisted(scale, b.id)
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
  const vx = (id: number, fins: number) => {
    const f = start(system(), id, { ...defaults, fins }, false)
    f.y += 123
    f.vy = 100
    f.pitch = 0.2
    f.throttle = 0
    step(f, 0.01)
    return f.vx
  }
  assert.ok(vx(2, 2) > vx(2, 0))
  assert.equal(vx(6, 2), vx(6, 0))
})
await test('coasting through multiple periods preserves the apsides', () => {
  const f = assisted(),
    before = measure(f)
  for (let i = 0; i < 25000; i++) step(f, 0.5)
  assert.ok(Math.abs(measure(f).ap - before.ap) < 2)
  assert.ok(Math.abs(measure(f).pe - before.pe) < 2)
})
await test('moon transfers spend fuel and circularize in the new reference frame', () => {
  for (const id of [6, 7, 8, 9, 13]) {
    const parent = system()[id].parent
    assert.ok(parent != null)
    const f = assisted(1, parent),
      target = f.bodies[id],
      dv = stats(f.stages).dv
    f.transfer = { leg: 'Wait', target }
    while (f.transfer && !f.end && f.t < 150000) transferStep(f, 0.5)
    assert.equal(f.b, target)
    assert.ok(f.orbit && !f.transfer && measure(f).e < 0.001)
    assert.ok(stats(f.stages).dv < dv)
  }
})

await test('stock assist coasts between burns and raises periapsis without diving', () => {
  const f = start(system(), 2, defaults)
  let coast = 0,
    peak = 0,
    forwardBurn = false
  for (let i = 0; i < 60 * 400 && f.auto && !f.end; i++) {
    step(f, 1 / 60)
    peak = Math.max(peak, measure(f).ap)
    if (f.auto && !f.thrust) coast++
    if (coast && f.thrust && Math.sin(f.pitch) > 0.95) forwardBurn = true
    assert.ok(Math.abs(f.pitch) < Math.PI * 0.56, 'nose tipped down at ' + f.t)
  }
  assert.ok(peak < 80000, 'peak projected altitude ' + peak)
  assert.ok(coast > 300 && forwardBurn)
  assert.ok(f.orbit && !f.auto && !f.throttle && measure(f).pe > f.b.H)
})
await test('assist passes through a spent core when its boosters run out', () => {
  const f = start(system(), 2, { ...defaults, tank: 3 })
  let enteredUpper = false
  for (let i = 0; i < 60 * 450 && f.auto && !f.end; i++) {
    step(f, 1 / 60)
    enteredUpper ||= f.stages.length === 1 && (f.thrust ?? 0) > 0
  }
  assert.ok(enteredUpper && f.orbit && !f.auto)
})

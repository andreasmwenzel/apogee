import { restitution } from '../src/flight/impulse.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chamber, dt, step, settled, stroke, totals, trials, type Trial } from './harness/chamber/model.ts'

function run(name: string, changes: Partial<Trial> = {}) {
  const w = chamber({ ...trials[name], ...changes })
  for (let i = 0; i < 12 / dt; i++) step(w)
  return w
}
await test('same approach on ice and pad, both settle without drifting in sleep', () => {
  const pad = run('Pad landing'),
    ice = run('Ice landing')
  assert.ok(pad.compression > ice.compression)
  assert.ok(ice.bodies[0].x > 10 * pad.bodies[0].x)
  for (const w of [pad, ice]) {
    assert.ok(w.bodies.every(settled))
    const before = structuredClone(w.bodies)
    step(w)
    assert.deepEqual(w.bodies, before)
  }
})
await test('support width changes the outcome, slope loads the uphill foot first', () => {
  const narrow = run('Tip test'),
    wide = run('Tip test', { stance: 2.8 }),
    slope = run('Hillside', { angle: 0 }),
    level = run('Hillside', { angle: 0, slope: 0 })
  assert.equal(level.hits[0].time, level.hits[1].time)
  assert.ok(Math.abs(narrow.bodies[0].angle) > 1.5)
  assert.ok(Math.abs(wide.bodies[0].angle) < 0.01)
  assert.match(slope.hits[0].name, /Right foot/)
  assert.ok(slope.hits[1].time > slope.hits[0].time)
  assert.deepEqual(narrow, run('Tip test'))
})
await test('gear can bottom out before the assembly breaks', () => {
  const dry = run('Hard drop', { descent: 14, fuel: 0 }),
    full = run('Hard drop', { descent: 14, fuel: 100 })
  assert.ok(dry.compression < stroke)
  assert.equal(full.compression, stroke)
  assert.equal(full.bodies.length, 1)
  const strike = chamber(trials['Hard drop'])
  for (let tick = 0; tick < 240 && strike.bodies.length === 1; tick++) step(strike)
  assert.equal(strike.bodies.length, 3)
  assert.ok(strike.bodies.every((b) => Math.abs(b.spin) < 1e-7))
  const crash = run('Hard drop')
  assert.ok(crash.bodies.length > 1)
  assert.ok(crash.hits.some((h) => h.cut))
  assert.equal(run('Hard drop', { breakable: false }).bodies.length, 1)
})
await test('direct and offset strikes and separation conserve momentum at every tick', () => {
  for (const name of ['Direct hit', 'Glancing hit', 'Rupture']) {
    const w = chamber(trials[name]),
      initial = totals(w.bodies)
    let energy = initial.K
    for (let i = 0; i < 12 / dt; i++) {
      step(w)
      const now = totals(w.bodies)
      for (const key of ['px', 'py', 'L'] as const) assert.ok(Math.abs(now[key] - initial[key]) < 1e-6)
      assert.ok(now.K <= energy + 1e-6)
      energy = now.K
    }
    assert.ok(energy < initial.K)
    if (name === 'Direct hit') assert.ok(Math.abs(w.bodies[1].spin) < 1e-9)
    if (name === 'Glancing hit') assert.ok(w.bodies[1].spin < -0.2)
    if (name === 'Rupture') assert.equal(w.bodies.length, 4)
  }
})
await test('surface and free target use the same restitution, a clear miss stays clear', () => {
  const fall = run('Pad landing', { a: 'Scout', drift: 0, gravity: 0, descent: 4 })
  assert.ok(Math.abs(fall.bodies[0].vy - restitution * fall.hits[0].speed) < 1e-8)
  const hit = run('Direct hit')
  const [a, b] = hit.bodies
  assert.ok(Math.abs(b.vx - a.vx - restitution * hit.hits[0].speed) < 1e-8)
  assert.equal(run('Direct hit', { offset: 10, drift: 40 }).hits.length, 0)
  assert.ok(Math.abs(run('Direct hit', { gravity: 9.81 }).hits[0].speed - hit.hits[0].speed) < 1e-9)
})

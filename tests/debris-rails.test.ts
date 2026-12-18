import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advanceRail, onRail, railTarget, vacuumStep } from '../src/flight/debris-rails.ts'
import { stage } from '../src/flight/sim.ts'
import { required } from '../src/required.ts'
import { terrainCeiling } from '../src/world/surface.ts'
import { pilot } from './harness/launch/mission.ts'

function orbit() {
  const { f } = pilot(1, true)
  const b = f.b,
    r = b.R + 200000,
    v = Math.sqrt(b.mu / r)
  stage(f)
  const p = required(f.released)[0]
  Object.assign(p, { x: 0, y: r, z: 0, vx: v, vy: 0, vz: 0, rate: 0.1, pitch: 0, bank: 0 })
  return { f, b, p, r, v }
}

await test('a coasting stage stays in orbit past two minutes and wakes on a later crossing', () => {
  const { f, b, p, r, v } = orbit()
  const target = railTarget(f)
  // An observer in the same coordinate range around another body is irrelevant.
  assert.ok(advanceRail(p, b, 1800, [{ ...target, b: f.bodies[6] }]))
  const angle = (1800 * v) / r
  assert.ok(Math.hypot(p.x - r * Math.sin(angle), p.y - r * Math.cos(angle)) < 0.001)
  assert.equal(p.age, 1800)
  assert.ok(Math.abs(Math.sin(p.pitch) - Math.sin(180)) < 1e-10)
  assert.ok(onRail(p))
  const saved = structuredClone(p)
  const crossing = { ...target, x: p.x, y: p.y, z: 500, vz: -60000 }
  assert.equal(advanceRail(p, b, 1 / 60, [crossing]), false)
  assert.equal(onRail(p), false)
  assert.deepEqual(p, saved)
  // Cached sweep eligibility must never influence the next propagation.
  assert.ok(advanceRail(p, b, 1, []))
  assert.ok(advanceRail(saved, b, 1, []))
  assert.deepEqual(p, saved)
})

await test('a long skip cannot tunnel through atmosphere or airless terrain', () => {
  const { f, p } = orbit()
  for (const b of [f.b, f.bodies[6]]) {
    const boundary = b.R + Math.max(b.H, terrainCeiling)
    const inbound = { ...p, y: boundary + 2000, vy: -3000, vx: 0 }
    const saved = structuredClone(inbound)
    assert.equal(advanceRail(inbound, b, 10, []), false)
    assert.equal(vacuumStep(inbound, b, 1), false)
    assert.deepEqual(inbound, saved)
    assert.equal(advanceRail({ ...inbound, y: boundary - 1 }, b, 1 / 60, []), false)
  }
})

await test('powered, destroyed and nearby bodies remain in local physics', () => {
  const { p, b, f } = orbit()
  const observer = railTarget(f)
  for (const local of [
    { ...p, force: 10 },
    { ...p, hit: 0 },
    { ...p, x: f.x, y: f.y },
  ]) {
    const saved = structuredClone(local)
    assert.equal(advanceRail(local, b, 1 / 60, [observer]), false)
    assert.deepEqual(local, saved)
  }
  assert.ok(advanceRail(p, b, 1 / 60, [observer]))
})

await test('the local vacuum step agrees with a circular orbit to a millimetre at two minutes', () => {
  const { p, b, r, v } = orbit()
  for (let i = 0; i < 7200; i++) assert.ok(vacuumStep(p, b, 1 / 60))
  const angle = (v * 120) / r
  assert.ok(Math.hypot(p.x - r * Math.sin(angle), p.y - r * Math.cos(angle)) < 0.001)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { stage } from '../src/flight/propulsion.ts'
import { advanceReleased } from '../src/flight/separation.ts'
import { createSession } from '../src/flight/session.ts'
import { measure } from '../src/flight/sim.ts'
import { bareHullLimit } from '../src/flight/thermal.ts'
import { required } from '../src/required.ts'
import { descent } from './harness/chamber/flight.ts'

function entry(speed: number, altitude = 45000) {
  const session = descent(2, 0)
  const f = required(session.state.f)
  f.podSeparator = true
  stage(f)
  const p = required(f.released)[0]
  Object.assign(p, { y: f.b.R + altitude, vx: speed, vy: -300, pitch: Math.PI / 2 })
  return { session, f, p }
}

await test('cold debris coasts without thermal state in vacuum', () => {
  const { f, p } = entry(2300, 200000)
  advanceReleased(f, 60)
  assert.equal(p.temperature, undefined)
  assert.equal(p.hit, undefined)
})

await test('a stage survives a gentle entry and burns up on a faster pass', () => {
  const slow = entry(2300)
  const fast = entry(3600)
  advanceReleased(slow.f, 63)
  advanceReleased(fast.f, 63)
  assert.ok(required(slow.p.temperature) > 285 && required(slow.p.temperature) < bareHullLimit)
  assert.equal(slow.p.hit, undefined)
  assert.ok(required(fast.p.temperature) >= bareHullLimit)
  assert.ok(fast.p.hit && !fast.p.groundHit)
  assert.ok(measure({ ...fast.p, b: fast.f.b }).alt > 40000)
  assert.equal(fast.f.end, undefined)
  advanceReleased(fast.f, 2)
  assert.equal(fast.f.released, undefined)
})

await test('resuming a hot stage reproduces its failure tick', () => {
  const { f, p, session } = entry(3600)
  for (let i = 0; i < 60 && (p.temperature ?? 0) < 610; i++) advanceReleased(f, 1)
  assert.equal(p.hit, undefined)
  assert.ok(required(p.temperature) > 600)
  const saved: unknown = JSON.parse(JSON.stringify(session.snapshot()))
  assert.ok(isCheckpoint(saved))
  const restored = required(createSession({ checkpoint: saved }).state.f)
  const resumedPiece = required(restored.released)[0]
  advanceReleased(f, 63)
  advanceReleased(restored, 63)
  assert.ok(p.hit)
  assert.equal(resumedPiece.hit, p.hit)
  required(required(saved.flight).released)[0].temperature = -1
  assert.equal(isCheckpoint(saved), false)
})

await test('the launch lab can isolate drag from entry heat', () => {
  const { f, p } = entry(3600)
  advanceReleased(f, 63, 0, { noEntryHeat: true })
  assert.equal(p.temperature, undefined)
  assert.equal(p.hit, undefined)
  assert.ok(p.vx < 3600)
})

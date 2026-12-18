import assert from 'node:assert/strict'
import { test } from 'node:test'
import { required } from '../src/required.ts'
import { descent } from './harness/chamber/flight.ts'
import { impact } from '../src/flight/impact.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { createSession } from '../src/flight/session.ts'
import { resolveContacts } from '../src/flight/contact.ts'
import { coastOffset, fragmentPose } from '../src/flight/wreck.ts'
import { pilot } from './harness/launch/mission.ts'
import { dt } from '../src/cooperative/model.ts'
import { geometry } from '../src/vehicle/assembly.ts'

await test('crushing follows the live stack from engine to nose and survives a save', () => {
  const session = descent(2, 0, 26),
    f = required(session.state.f)
  const blueprint = structuredClone(f.config)
  while (!f.end && !f.landed && f.t < 3) session.tick()
  assert.ok(f.landed && f.capsule)
  const w = required(f.wreck)
  assert.deepEqual(
    w.pieces.map((p) => p.nodes[0].slot),
    ['tank', 'engine'],
  )
  assert.equal(w.pieces[1].destroy, 0)
  assert.ok(required(w.pieces[0].destroy) > 0)
  assert.deepEqual(f.config, blueprint)
  const save: unknown = JSON.parse(JSON.stringify(session.snapshot()))
  assert.ok(isCheckpoint(save))
  const restored = createSession({ checkpoint: save })
  assert.deepEqual(restored.state.f?.wreck, w)
  for (let i = 0; i < 310; i++) restored.tick()
  assert.equal(restored.state.f?.wreck, undefined)
})

await test('nose strike frees a connected lower assembly with deterministic spin, fall and rebound', () => {
  const f = required(descent(2, 0).state.f)
  f.gear = false
  f.pitch = Math.PI
  f.rate = 1
  assert.equal(impact(f, 25, -25), false)
  const w = required(f.wreck)
  const part = required(w.pieces.find((p) => p.destroy == null))
  assert.deepEqual(
    part.nodes.map((n) => n.slot),
    ['tank', 'engine'],
  )
  assert.equal(w.pieces[0].destroy, 0)
  const start = fragmentPose(w, part, 0, 'Pad')
  const later = fragmentPose(w, part, 0.5, 'Pad')
  assert.notEqual(start.pitch, later.pitch)
  assert.ok(later.y > 0)
  assert.deepEqual(fragmentPose(w, part, 0, 'Pad'), start)
  assert.deepEqual(fragmentPose(w, part, 0.5, 'Pad'), later)
})

await test('shared impact refreshes damaged hulls and a gentle touch preserves both ships', () => {
  for (const speed of [1, 20]) {
    const ships = [-1, 1].map((sign, id) => {
      const f = pilot(id).f
      const start = { x: sign * 4.33, y: f.b.R + 200000, z: 0 }
      Object.assign(f, start, { vx: -sign * speed, vy: 0, vz: 0, x: start.x - sign * speed * dt })
      return { id, f, start }
    })
    let changes = 0
    resolveContacts(ships, dt, () => {}, {
      refresh() {
        changes++
      },
    })
    assert.equal(changes, speed === 1 ? 0 : 2)
    for (const { f } of ships) {
      if (speed === 1) {
        assert.ok(!f.wreck && !f.hull)
        continue
      }
      assert.ok(f.wreck && f.hull)
      assert.equal(f.wreck.pieces.filter((p) => p.destroy != null).length, 1)
      assert.equal(
        geometry(f.hull).rows.length + f.wreck.pieces.flatMap((p) => p.nodes).length,
        geometry(f.config).rows.length,
      )
      assert.equal(f.throttle, 0)
      const before = coastOffset(f, f.wreck, 0)
      assert.equal(before.x, 0)
      f.x += 100
      assert.ok(coastOffset(f, f.wreck, 0).x < -30)
    }
  }
})

await test('cancelling a skid departure before the tick keeps the original contacts', () => {
  const s = descent(5, 3)
  const f = required(s.state.f)
  for (let i = 0; i < 120; i++) s.tick()
  const contact = required(f.landing)
  assert.ok(s.dispatch({ type: 'throttle', value: 1 }))
  assert.ok(s.dispatch({ type: 'throttle', value: 0 }))
  s.tick()
  assert.equal(f.landing, contact)
})

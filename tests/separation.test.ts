import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stage, stageMass } from '../src/flight/propulsion.ts'
import { crossing } from './harness/launch/crossing.ts'
import { required } from '../src/required.ts'
import { geometry } from '../src/vehicle/assembly.ts'
import { localScale } from '../src/world/ground.ts'
import { measure, noseDirection } from '../src/flight/sim.ts'
import { strike, ruptureImpulse } from '../src/flight/strike.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { createSession } from '../src/flight/session.ts'
import { descent } from './harness/chamber/flight.ts'
import { crushDistance } from '../src/flight/wreck.ts'
import { Replication } from '../src/cooperative/replication.ts'

await test('live motors keep burning independently after release and replay from checkpoint', () => {
  const { room, a, step } = crossing()
  for (let i = 0; i < 70; i++) step()
  const p = required(a.released)[0]
  assert.equal(a.throttle, 0)
  assert.equal(p.force, 450000)
  const fuel = p.fuel
  const saved: unknown = JSON.parse(JSON.stringify(required(room.members.get(1)).session.snapshot()))
  assert.ok(isCheckpoint(saved))
  const restored = createSession({ checkpoint: saved })
  required(restored.state.f).throttle = 1
  for (let i = 0; i < 40; i++) {
    step()
    restored.tick()
  }
  assert.ok(p.fuel < fuel)
  assert.deepEqual(
    JSON.parse(JSON.stringify(restored.state.f?.released)),
    JSON.parse(JSON.stringify(a.released)),
  )
})
await test('a detached B-18 strikes another pilot, leaving its twin in powered flight', () => {
  const { room, a, b, step } = crossing()
  const rep = new Replication(room)
  let published = false
  for (let i = 0; i < 180; i++) {
    step()
    rep.publish(
      () => true,
      (member, msg) => {
        if (member.id === 2 && msg.contacts) {
          assert.ok(msg.state?.flight?.wreck)
          assert.ok(msg.shapes?.find((s) => s.id === 1)?.released?.some((p) => p.hit != null))
          published = true
        }
      },
    )
  }
  assert.ok(published)
  assert.ok(b.capsule && b.wreck && !a.wreck)
  const [hit, free] = required(a.released)
  assert.ok(hit.hit && hit.fuel > 0 && !hit.force)
  assert.ok(free.force && free.fuel < hit.fuel)
  const engine = required(b.released)[0]
  assert.equal(engine.nodes?.[0].slot, 'engine')
  assert.ok(engine.age > 0 && engine.mass > 0)
  assert.ok(b.wreck.pieces.every((p) => p.destroy != null))
})
await test('opposite impulses conserve momentum and leave most dissipated energy as heat', () => {
  const j = ruptureImpulse(100, 300, 4000)
  const a = j / 100,
    b = -j / 300
  assert.equal(a * 100 + b * 300, 0)
  assert.ok(Math.abs((100 * a * a + 300 * b * b) / 2 - 200) < 1e-8)
  assert.equal(ruptureImpulse(1, 2, 0), 0)
})
await test('the collapsing stack slows after each axial crush', () => {
  const s = descent(2, 0, 45),
    f = required(s.state.f)
  while (!f.end && f.t < 2) s.tick()
  const w = required(f.wreck),
    [a, b, c] = required(w.crush)
  assert.ok((b.distance - a.distance) / (b.time - a.time) > (c.distance - b.distance) / (c.time - b.time))
  assert.equal(w.pieces[0].destroy, c.time)
  assert.equal(crushDistance(w, b.time), b.distance)
  assert.equal(crushDistance(w, c.time), c.distance)
})
await test('the final separation counts the command pod mass only once', () => {
  const f = required(descent(2, 0).state.f)
  f.podSeparator = true
  const before = stageMass(f.stages[0])
  stage(f)
  assert.ok(f.capsule)
  assert.equal(required(f.released)[0].mass + stageMass(f.stages[0]), before)
})
await test('released boosters can still strike after the carrier is lost', () => {
  const { room, a, b, step } = crossing()
  for (let i = 0; i < 80; i++) step()
  a.end = 'Impact'
  const fuel = required(a.released)[0].fuel
  const notices: string[] = []
  room.onEvent = (id, e) => {
    if (id === 1 && e.message) notices.push(e.message)
  }
  for (let i = 0; i < 100; i++) step()
  assert.ok(b.wreck && required(a.released)[0].hit)
  assert.ok(required(a.released)[1].fuel < fuel)
  assert.deepEqual(notices, [])
  assert.match(room.reason, /debris and P2/)
})

await test('an airborne strike and an inline separation preserve the original hardware positions', () => {
  for (const pitch of [0, Math.PI / 2, -0.65])
    for (const mode of ['strike', 'stage']) {
      const f = required(descent(2, 0).state.f)
      f.y = f.b.R + 200000
      f.pitch = pitch
      f.yaw = 0.7
      f.podSeparator = true
      const { rows, height } = geometry(f.config)
      // At the launch meridian local up is +y and north is -z.
      const point = (along: number) => {
        const d = (along - height / 2) / localScale
        return [
          f.x + d * Math.sin(pitch) * Math.cos(f.yaw),
          f.y + height / (2 * localScale) + d * Math.cos(pitch),
          f.z - d * Math.sin(pitch) * Math.sin(f.yaw),
        ]
      }
      const engine = required(rows.at(-1))
      const expected = point(mode === 'stage' ? rows[1].top / 2 : engine.base + engine.size / 2)
      const nose = point(height)
      if (mode === 'stage') stage(f)
      else assert.ok(strike(f, rows[1].base + rows[1].size / 2, 1e7, 0, 100, 1e8))
      const body = required(f.released)[0]
      assert.ok(
        Math.hypot(body.x - expected[0], body.y - expected[1], body.z - expected[2]) < 1e-7,
        mode + ' center ' + pitch,
      )
      const h = geometry(f.hull ?? f.config, 0).height / (2 * localScale)
      const m = measure(f),
        axis = noseDirection(f, m)
      // Re-evaluating the radial basis after the shift adds a small curvature error.
      assert.ok(
        Math.hypot(
          f.x + h * (m.ux + axis.x) - nose[0],
          f.y + h * (m.uy + axis.y) - nose[1],
          f.z + h * (m.uz + axis.z) - nose[2],
        ) < 0.001,
        mode + ' nose ' + pitch,
      )
    }
})

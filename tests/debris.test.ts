import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crossing } from './harness/launch/crossing.ts'
import { command, launch } from './harness/launch/mission.ts'
import { impactDefaults } from '../src/flight/impact-settings.ts'
import { required } from '../src/required.ts'
import { measure } from '../src/flight/sim.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { createSession } from '../src/flight/session.ts'
import { FlightRoom } from '../src/cooperative/room.ts'
import { onRail } from '../src/flight/debris-rails.ts'
import { advanceReleased } from '../src/flight/separation.ts'
import { descent } from './harness/chamber/flight.ts'
import { fixedPosition } from '../src/flight/rotation.ts'
import { impact } from '../src/flight/impact.ts'

await test('a detached engine transfers momentum to a third pilot after the original wreck expires', () => {
  const { room, step, b } = crossing()
  for (let i = 0; i < 490; i++) step()
  assert.equal(b.wreck, undefined)
  const engine = required(b.released)[0]
  assert.equal(engine.nodes?.[0].slot, 'engine')
  const c = launch(room, room.join(), true)
  const m = measure({ ...engine, b: b.b })
  // Cross the actual trajectory from out of plane. No kick is applied to the engine.
  Object.assign(c, {
    x: engine.x - 12 * m.ux,
    y: engine.y - 12 * m.uy,
    z: 12,
    vx: engine.vx,
    vy: engine.vy,
    vz: -40,
  })
  const hits: number[][] = []
  room.onContact = (a, b, first) => {
    if (first) hits.push([a, b])
  }
  const vz = engine.vz
  for (let i = 0; i < 22; i++) step()
  assert.deepEqual(hits, [[2, 3]])
  assert.ok(engine.hit && engine.vz < vz)
  assert.ok(c.vz > -39.9)
})

await test('impact settings are bounded, local to a room and inherited by late launches', () => {
  const room = new FlightRoom(),
    host = room.join(),
    guest = room.join()
  const f = launch(room, host)
  const settings = { ...impactDefaults, kick: 9, drag: 0 }
  command(room, guest, 'impacts', settings)
  command(room, host, 'impacts', { ...settings, kick: Infinity })
  command(room, host, 'impacts', { ...settings, drag: -1 })
  assert.equal(f.impacts, undefined)
  command(room, host, 'impacts', settings)
  assert.equal(f.impacts, undefined)
  room.tune(impactDefaults)
  command(room, guest, 'impacts', settings)
  assert.deepEqual(f.impacts, impactDefaults)
  command(room, host, 'impacts', settings)
  assert.deepEqual(f.impacts, settings)
  assert.deepEqual(launch(room, guest).impacts, settings)
  assert.equal(new FlightRoom().impacts, undefined)
  command(room, host, 'impacts', impactDefaults)
  assert.deepEqual(guest.session.state.f?.impacts, impactDefaults)
})

await test('debris rebound runs in the moving ground frame and respects saved tuning', () => {
  const rebounds = [0, 0.75].map((restitution) => {
    const s = descent(2, 0),
      f = required(s.state.f)
    assert.ok(s.dispatch({ type: 'impacts', value: { ...impactDefaults, restitution, lifetime: 5 } }))
    f.gear = false
    f.pitch = Math.PI
    impact(f, 25, -25)
    const body = required(f.released)[0]
    body.y = f.b.R + body.length / 2 + 0.01
    body.vy = -2
    const checkpoint: unknown = JSON.parse(JSON.stringify(s.snapshot()))
    assert.ok(isCheckpoint(checkpoint))
    const restored = createSession({ checkpoint })
    restored.tick()
    const live = required(restored.state.f),
      p = required(live.released)[0]
    const rebound = measure({ ...p, b: f.b }).vr
    advanceReleased(live, 5)
    assert.equal(live.released, undefined)
    if (checkpoint.flight?.impacts) checkpoint.flight.impacts.restitution = 2
    assert.ok(!isCheckpoint(checkpoint))
    return rebound
  })
  assert.ok(rebounds[1] > 0 && rebounds[1] > rebounds[0])
})

await test('a terminal ground strike keeps the camera and secondary burst over the rotating site', () => {
  const s = descent(2, 0),
    f = required(s.state.f)
  f.pitch = Math.PI
  f.gear = false
  impact(f, 25, -25)
  const site = fixedPosition(f),
    p = required(f.released)[0]
  for (let i = 0; i < 100; i++) s.tick()
  assert.ok(p.groundHit)
  const point = () => fixedPosition({ ...p, b: f.b, t: f.t })
  const first = point()
  for (let i = 0; i < 30; i++) s.tick()
  assert.ok(Math.abs(fixedPosition(f).x - site.x) < 1e-6)
  assert.ok(Math.abs(point().x - first.x) < 1e-6)
})

await test('recoil changes the separation after a strike without moving first contact', () => {
  const contacts: (number | undefined)[] = []
  const distances = [0, 0.05, 0.2].map((recoil) => {
    const { room, b, step } = crossing()
    room.tune({ ...impactDefaults, recoil })
    let hit: number | undefined
    room.onContact = () => {
      hit ??= room.tick
    }
    for (let i = 0; i < 468; i++) step()
    assert.ok(hit !== undefined)
    contacts.push(hit)
    const p = required(b.released)[0]
    return Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z)
  })
  assert.deepEqual(contacts, [contacts[0], contacts[0], contacts[0]])
  assert.ok(distances[0] < distances[1] && distances[1] < distances[2])
})

await test('spent orbital debris follows the full force calculation through atmospheric entry', () => {
  const { b, step } = crossing()
  for (let i = 0; i < 180; i++) step()
  const engine = required(b.released)[0]
  Object.assign(engine, {
    x: 0,
    y: b.b.R + b.b.H + 100,
    z: 0,
    vx: 500,
    vy: -100,
    vz: 5,
    fuel: 0,
    force: 0,
    rate: 0.7,
    yawRate: 0.4,
    rollRate: 0.1,
  })
  const control = structuredClone(engine)
  const reference = { ...b, released: [control] }
  for (let i = 0; i < 120; i++) {
    // Request thrust with an empty tank to exercise the general path at zero burn.
    control.force = 1
    advanceReleased(reference, 1 / 60)
    advanceReleased(b, 1 / 60)
    assert.deepEqual(engine, control)
  }
  assert.ok(measure({ ...engine, b: b.b }).alt < b.b.H)
})

await test('a fragment can cross both sides of the rejection box in one tick', () => {
  const { b, room, step } = crossing()
  for (let i = 0; i < 180; i++) step()
  const engine = required(b.released)[0]
  engine.age = 121
  engine.z = 500
  step()
  assert.ok(onRail(engine))
  assert.equal(b.released?.[0], engine)
  const c = launch(room, room.join(), true)
  const m = measure({ ...engine, b: b.b })
  Object.assign(c, {
    x: engine.x - 12 * m.ux,
    y: engine.y - 12 * m.uy,
    z: engine.z + 100,
    vx: engine.vx,
    vy: engine.vy,
    vz: -12000,
  })
  const hits: number[][] = []
  room.onContact = (a, b) => hits.push([a, b])
  step()
  assert.ok(!onRail(engine))
  assert.ok(hits.some(([a, b]) => a === 2 && b === 3))
})

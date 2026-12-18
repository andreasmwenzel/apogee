import { restitution } from '../src/flight/impulse.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { freeFlight, resolveContacts, type Sweep } from '../src/flight/contact.ts'
import { massProperties } from '../src/flight/mass.ts'
import { pilot } from './harness/launch/mission.ts'
import { dt, track } from '../src/cooperative/model.ts'
import { Samples } from '../src/cooperative/wire.ts'
import { stage } from '../src/flight/sim.ts'

function ship(id: number, x: number, vx: number, z = 0): Sweep {
  const { f } = pilot(id)
  const start = { x, y: f.b.R + 200000, z }
  Object.assign(f, start, { x: x + vx * dt, vx, vy: 0, vz: 0, throttle: 0 })
  return { id, f, start }
}
function totals(ships: Sweep[]) {
  const p = [0, 0, 0]
  let energy = 0
  for (const { f } of ships) {
    const m = massProperties(f).mass
    for (const [i, v] of [f.vx, f.vy, f.vz].entries()) {
      p[i] += m * v
      energy += (m * v * v) / 2
    }
  }
  return { p, energy }
}
function collide(...ships: Sweep[]) {
  const before = totals(ships)
  const events: number[][] = []
  resolveContacts(ships, dt, (a, b) => events.push([a, b]))
  const after = totals(ships)
  for (const [i, v] of before.p.entries()) assert.ok(Math.abs(v - after.p[i]) < 1e-5)
  assert.ok(after.energy <= before.energy + 1e-5)
  return events
}
await test('fast cores cannot tunnel past each other in a tick, even after staging', () => {
  const a = ship(1, -12, 1500),
    b = ship(2, 12, -1500)
  const closing = a.f.vx - b.f.vx
  stage(b.f)
  assert.ok(massProperties(a.f).mass > massProperties(b.f).mass)
  assert.deepEqual(collide(a, b), [[1, 2]])
  assert.ok(a.f.x < b.f.x)
  assert.ok(Math.abs(b.f.vx - a.f.vx - closing * restitution) < 0.1)
  assert.ok(1500 - a.f.vx < b.f.vx + 1500)
})
await test('a glancing impact deflects both ships and a nearby miss leaves velocities unchanged', () => {
  const a = ship(1, -10, 1200),
    b = ship(2, 0, 0, 4)
  assert.deepEqual(collide(a, b), [[1, 2]])
  assert.ok(a.f.vz < 0 && b.f.vz > 0 && a.f.vx > 0)
  // The Meridian stage is now three scene units wide.
  assert.equal(collide(ship(1, -10, 1200), ship(2, 0, 0, 7)).length, 1)
  const fast = ship(1, -10, 1200),
    clear = ship(2, 0, 0, 9)
  assert.deepEqual(collide(fast, clear), [])
  assert.deepEqual([fast.f.vx, fast.f.vz, clear.f.vx, clear.f.vz], [1200, 0, 0, 0])
})
await test('separating overlap is corrected without adding a rebound', () => {
  const a = ship(1, -2, -1),
    b = ship(2, 2, 1)
  assert.deepEqual(collide(a, b), [[1, 2]])
  assert.ok(b.f.x - a.f.x > 5.7)
  assert.equal(b.f.vx, 1)
})
await test('resolve the nearest impact first regardless of pilot slot or join order', () => {
  const a = ship(1, -16, 2400),
    b = ship(3, 0, 0),
    c = ship(2, 12, 0)
  const events = collide(c, b, a)
  assert.deepEqual(events.slice(0, 2), [
    [1, 3],
    [2, 3],
  ])
  assert.ok(c.f.vx > 0)
})
await test('pitched hull, inactive ship and different reference frames', () => {
  const a = ship(1, -20, 15),
    b = ship(2, 0, 0)
  assert.deepEqual(collide(a, b), [])
  a.f.pitch = Math.PI / 2
  assert.ok(collide(a, b).length)
  b.f.b = b.f.bodies[1]
  assert.deepEqual(collide(a, b), [])
  b.f.landed = true
  assert.equal(freeFlight(b.f), false)
})
await test('a contact snapshot invalidates the previous velocity for prediction', () => {
  const p = pilot(1),
    samples = new Samples()
  for (let i = 0; i < 3; i++) {
    p.f.t = i / 10
    samples.receive({ roster: [1], tracks: [track(p)], contacts: i === 2 ? [1] : undefined })
    assert.equal(samples.previous.has(1), i === 1)
  }
})

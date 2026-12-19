import assert from 'node:assert/strict'
import test from 'node:test'
import { fragmentContacts } from './harness/station/fragment-contact.ts'
import { FlightRoom } from '../src/cooperative/room.ts'
import { dt } from '../src/cooperative/model.ts'
import { launch } from './harness/launch/mission.ts'
import { wheel } from './harness/station/breakup.ts'
import { DebrisFeed } from '../src/cooperative/debris-feed.ts'
import { impactDefaults } from '../src/flight/impact-settings.ts'
import { stationRun } from './harness/station/scenario.ts'

const room = new FlightRoom()
const ship = launch(room, room.join(), true)
const body = ship.b
const template = wheel(ship, 0).modules[0]
function piece(x: number, vx: number, mass = 1) {
  return {
    ...template,
    x,
    y: body.R + 200000,
    z: 0,
    vx,
    vy: 0,
    vz: 0,
    age: 1,
    pitch: 0,
    yaw: 0,
    bank: 0,
    mass,
    length: 2,
    radius: 1,
    impact: 1000,
  }
}
await test('swept fast crossing conserves momentum and sends both corrections', () => {
  const a = piece(3, 360),
    b = piece(0, 0, 3)
  const feed = new DebrisFeed()
  room.debris.retain(ship, 1, body, [a, b])
  const field = () => room.debris.field([])
  const initial = feed.take(field(), ship, 0)
  assert.equal(initial?.put.length, 2)
  assert.equal(
    fragmentContacts(body, [a, b], dt, impactDefaults.restitution, (p) => room.debris.changed(p)),
    1,
  )
  assert.ok(Math.abs(a.vx + 3 * b.vx - 360) < 1e-9)
  assert.ok(Math.abs(b.vx - a.vx - 72) < 1e-9)
  assert.ok(a.x < b.x)
  assert.equal(feed.take(field(), ship, 6)?.put.length, 2)
})
await test('off-centre hits spin a long tank and can destroy the lighter projectile', () => {
  const tank = { ...piece(0, 0, 5), length: 10 }
  const round = { ...piece(-1.9, 30), y: tank.y + 3, impact: 5, force: 100 }
  assert.equal(
    fragmentContacts(body, [tank, round], dt, 0.2, () => {}),
    1,
  )
  assert.ok(tank.rate > 0)
  assert.equal(round.hit, 1)
  assert.equal(round.force, 0)
  assert.equal(tank.hit, undefined)
  assert.ok(Math.abs(tank.vx * 5 + round.vx - 30) < 1e-9)
  assert.equal(
    fragmentContacts(body, [tank, round], dt, 0.2, () => {}),
    0,
  )
})
await test('separating overlaps and close flybys receive no impulse', () => {
  const a = piece(-1, -2),
    b = piece(0, 0)
  const miss = { ...piece(3, 360), z: 2.01 }
  assert.equal(
    fragmentContacts(body, [a, b, miss], dt, 0.2, () => assert.fail()),
    0,
  )
})
await test('a manual release creates secondary impacts without any pilot touching the ring', () => {
  const r = new FlightRoom(),
    pilot = r.join()
  const run = stationRun(r, pilot, 'crash')
  r.input(pilot, { seq: 1, command: { type: 'triggerScenario' } })
  let shipHits = 0
  r.onContact = () => shipHits++
  r.step(run)
  const ring = r.debris.detached[0].f.released
  assert.equal(ring?.length, 64)
  for (let i = 0; i < 15; i++) r.step(run)
  assert.equal(shipHits, 0)
  assert.ok(ring?.some((p) => Math.abs(p.rate) + Math.abs(p.yawRate) > 0.001))
})

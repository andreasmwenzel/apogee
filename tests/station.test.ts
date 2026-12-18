import assert from 'node:assert/strict'
import test from 'node:test'
import { FlightRoom } from '../src/cooperative/room.ts'
import { stationRun } from './harness/station/scenario.ts'
import { required } from '../src/required.ts'

void test('three independent strikes transfer momentum and disperse real hardware', () => {
  const room = new FlightRoom(),
    pilot = room.join(),
    run = stationRun(room, pilot)
  assert.equal(room.active().length, 8)
  const f = required(pilot.session.state.f)
  assert.equal(f.stages[0].rcs?.length, 8)
  assert.equal(f.stages[0].force, 510000)
  assert.equal(room.debris.field(room.active()).size, 195)
  const wheels = room.debris.detached.map((d) => required(d.f.released))
  const incoming = wheels.map((w) => w[0])
  function momentum() {
    return wheels.map((w) =>
      (['vx', 'vy', 'vz'] as const).map((k) => w.reduce((sum, p) => sum + p.mass * p[k], 0)),
    )
  }
  for (let i = 0; i < 500; i++)
    room.step(() => {
      const before = momentum()
      run()
      momentum().forEach((v, j) => v.forEach((n, k) => assert.ok(Math.abs(n - before[j][k]) < 1e-5)))
    })
  assert.deepEqual(
    incoming.map((p) => Math.round(required(p.hit) * 60)),
    [217, 333, 457],
  )
  for (const w of wheels) assert.ok(w.slice(1).every((p) => p.rate !== 0))
})

void test('a missed tank does not trigger a timed explosion', () => {
  const room = new FlightRoom(),
    pilot = room.join(),
    run = stationRun(room, pilot)
  const [tank, rim] = required(room.debris.detached[0].f.released)
  tank.z += 100
  for (let i = 0; i < 300; i++) room.step(run)
  assert.equal(tank.hit, undefined)
  assert.equal(rim.rate, 0)
})

void test('first browser command changes the crossing', () => {
  function crossing(slide: number) {
    const room = new FlightRoom(),
      pilot = room.join(),
      run = stationRun(room, pilot)
    let hit = false
    room.onContact = (a, b) => {
      if (a === pilot.id || b === pilot.id) hit = true
    }
    for (let i = 0; i < 1250; i++) {
      if (i === 200 || i === 800)
        room.input(pilot, {
          seq: i === 200 ? 1 : 2,
          command: { type: 'slide', value: i === 200 ? slide : 0 },
        })
      room.step(run)
    }
    assert.equal(pilot.ack, 2)
    return hit
  }
  assert.equal(crossing(0), false)
  assert.equal(crossing(1), true)
})

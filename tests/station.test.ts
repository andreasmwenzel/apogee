import assert from 'node:assert/strict'
import test from 'node:test'
import { FlightRoom } from '../src/cooperative/room.ts'
import { stationRun, stationField } from './harness/station/scenario.ts'
import { required } from '../src/required.ts'

void test('station fragments disperse in balanced pairs', () => {
  const room = new FlightRoom(),
    pilot = room.join()
  stationRun(room, pilot)
  assert.equal(room.active().length, 8)
  assert.equal(room.debris.field(room.active()).size, 192)
  const pieces = stationField(required(pilot.session.state.f))
  for (let i = 0; i < pieces.length; i += 2) {
    const a = pieces[i],
      b = pieces[i + 1]
    assert.equal(a.mass, b.mass)
    for (const k of ['vx', 'vy', 'vz'] as const)
      assert.ok(Math.abs(a[k] + b[k] - pieces[0][k] - pieces[1][k]) < 1e-9)
  }
})

void test('the first browser RCS command can dodge the first crossing', () => {
  function crossing(slide: number) {
    const room = new FlightRoom(),
      pilot = room.join(),
      run = stationRun(room, pilot)
    let hit = false
    room.onContact = (a, b) => {
      if (a === pilot.id || b === pilot.id) hit = true
    }
    for (let i = 0; i < 1000; i++) {
      if (i === 200 || i === 800)
        room.input(pilot, {
          seq: i === 200 ? 1 : 2,
          command: { type: 'slide', value: i === 200 ? slide : 0 },
        })
      run()
      room.step()
    }
    assert.equal(pilot.ack, 2)
    return hit
  }
  assert.equal(crossing(0), true)
  assert.equal(crossing(1), false)
})

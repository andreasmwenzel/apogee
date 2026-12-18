import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FlightRoom } from '../server/cooperative.ts'
import { design } from '../src/vehicle/parts.ts'
import { required } from '../src/required.ts'
import { measure } from '../src/flight/sim.ts'

function member(room: FlightRoom) {
  const out: string[] = []
  const peer = room.join({
    bufferedAmount: 0,
    send(data: unknown) {
      if (typeof data === 'string') out.push(data)
    },
    ping() {},
    terminate() {},
  })
  const command = (type: string, value?: unknown) =>
    room.input(peer, { seq: peer.ack + 1, command: { type, value } })
  return { peer, out, command, launch: () => command('launch', { site: 2, config: design() }) }
}
await test('flight rooms isolate clocks, designs and control authority across eight staggered launches', () => {
  const room = new FlightRoom(),
    other = new FlightRoom()
  const crew = Array.from({ length: 8 }, () => member(room))
  const [host, guest] = crew
  for (const p of crew) {
    p.launch()
    room.step()
  }
  for (let i = 0; i < 600; i++) room.step()
  for (const { peer } of crew) {
    const f = required(peer.session.state.f)
    assert.ok(!f.end && measure(f).alt > 100)
    assert.ok(Math.abs(peer.session.state.epoch + f.t - room.clock.tick / 60) < 1e-6)
  }
  guest.command('rate', 4)
  assert.equal(room.clock.rate, 1)
  host.command('rate', 2)
  room.step()
  assert.equal(room.clock.tick, 610)
  assert.equal(other.clock.tick, 0)
  guest.command('throttle', 0)
  room.input(guest.peer, { seq: guest.peer.ack, command: { type: 'throttle', value: 1 } })
  assert.equal(guest.peer.session.state.f?.throttle, 0)
  assert.equal(host.peer.session.state.f?.throttle, 1)
  guest.command('rate', 1)
  assert.equal(room.clock.rate, 2)
  host.command('rate', 10)
  room.step()
  assert.equal(room.clock.rate, 1)
  assert.match(room.clock.reason, /thrust/)
  guest.command('retire')
  assert.equal(room.clock.pilots.size, 7)
  room.leave(host.peer.id)
  assert.equal(room.host, guest.peer.id)
})
await test('staging refreshes peer geometry while ordinary steering only checkpoints the owner', () => {
  const room = new FlightRoom()
  const a = member(room),
    b = member(room)
  a.launch()
  b.launch()
  function publish() {
    for (let i = 0; i < 6; i++) room.step()
  }
  publish()
  assert.match(required(b.out.at(-1)), /"shapes"/)
  a.command('steer', 1)
  publish()
  assert.doesNotMatch(required(b.out.at(-1)), /"shapes"|"state"/)
  assert.match(required(a.out.at(-1)), /"state"/)
  a.command('stage')
  publish()
  assert.match(required(b.out.at(-1)), /"shapes"/)
  const f = required(a.peer.session.state.f)
  assert.equal(f.stages.length, 2)
  assert.equal(b.peer.session.state.f?.stages.length, 3)
})
await test('a pilot can request a shared warp stop on a real maneuver without executing it', () => {
  const room = new FlightRoom(),
    host = member(room),
    guest = member(room)
  guest.launch()
  const f = required(guest.peer.session.state.f)
  Object.assign(f, { x: 0, y: f.b.R + 200000, z: 0, vy: 0, vz: 0, throttle: 0, orbit: true })
  f.vx = measure(f).circular
  guest.command('node')
  const node = required(f.node)
  node.at = 0.1
  guest.command('stop')
  host.command('rate', 10)
  room.step()
  assert.equal(room.clock.rate, 1)
  assert.match(room.clock.reason, /maneuver/)
  room.step()
  assert.equal(guest.peer.stop, false)
  assert.ok(!node.armed)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FlightRoom } from '../src/cooperative/room.ts'
import { blocker, distance, estimate, track } from '../src/cooperative/model.ts'
import { Replication } from '../src/cooperative/replication.ts'
import { Samples } from '../src/cooperative/wire.ts'
import { command, restart, pilot, type Switch } from './harness/launch/mission.ts'
import { step } from '../src/flight/sim.ts'
import { required } from '../src/required.ts'

function room(orbit = false, disabled: Switch[] = [], count = 8) {
  const m = new FlightRoom()
  for (let i = 0; i < count; i++) m.join()
  restart(m, orbit, disabled)
  return m
}
await test('all eight launch sites clear terrain and defaults match the production flight', () => {
  const m = room(),
    solo = pilot(1)
  for (let i = 0; i < 1800; i++) {
    m.step()
    step(solo.f, 1 / 60)
  }
  for (const { f } of m.active()) assert.ok(!f.end && f.peak > 3500)
  assert.deepEqual(track(m.active()[0]), track(solo))
})
await test('boundary on last ship precedes thrust and timed stop', () => {
  const m = room(true)
  const first = required(m.members.get(1))
  m.active()[0].f.throttle = 1
  first.pauseAt = 1 / 60
  const last = m.active()[7].f
  Object.assign(last, { x: 0, y: last.b.soi - 1, vx: 0, vy: 5000 })
  m.rate = 10
  m.step()
  assert.match(m.reason, /P8.*boundary/)
  restart(m, true, [])
  first.pauseAt = 0.1
  m.rate = 10
  m.step()
  assert.equal(m.rate, 1)
  assert.ok(m.tick <= 6)
  assert.match(m.reason, /P1.*maneuver/)
  restart(m, true, [])
  m.rate = 10
  m.step()
  assert.equal(m.tick, 10)
  m.active()[7].f.throttle = 1
  m.step()
  assert.match(m.reason, /P8.*thrust/)
  restart(m, false, [])
  for (const p of m.active()) p.f.throttle = 0
  assert.match(blocker(m.active(), 0), /atmosphere/)
})
await test('replayed stage is applied once and remote velocity history expires', () => {
  const m = room(false, [], 1),
    member = required(m.members.get(1))
  const before = track(m.active()[0])
  const input = { seq: member.ack + 1, command: { type: 'stage' } }
  m.input(member, input)
  m.input(member, input)
  m.step()
  const now = track(m.active()[0])
  assert.equal(now.stages, before.stages - 1)
  assert.deepEqual(estimate(now, 0.2, before), estimate(now, 0.2))
  assert.ok(estimate(now, 1).stale)
  assert.equal(estimate(now, now.t + 50 / 30, before, 34, 50).stale, false)
  assert.equal(estimate(now, now.t + 5.1, before, 102, 50).stale, true)
  const capped = now.t + 0.5
  assert.equal(estimate(now, capped, before, 500).stale, false)
  assert.ok(estimate(now, capped, before, 501).stale)
  assert.equal(distance(estimate(now, 2), estimate(now, 1)), 0)
})
await test('lab controls isolate aerodynamic forces, fin response and heat sources', () => {
  function trial(disabled: Switch[]) {
    const m = room(false, disabled, 1)
    for (let i = 0; i < 900; i++) m.step()
    return m.active()[0].f
  }
  const normal = trial([]),
    off = trial(['noAirForces', 'noEntryHeat', 'noFinResponse']),
    dark = trial(['noExternalHeat'])
  assert.ok(normal.drag > 0 && normal.heatFlux > 0)
  assert.equal(off.drag, 0)
  assert.equal(off.heatFlux, 0)
  assert.ok(normal.temperature > dark.temperature)
  assert.ok(off.peakHeat >= off.temperature)
  assert.deepEqual(off.finState, pilot(1).f.finState)
})
await test('distant deltas retain samples, staging and departures refresh geometry', () => {
  const m = room(true),
    rep = new Replication(m),
    samples = new Samples()
  function publish() {
    let count = 0
    for (let i = 0; i < 6; i++) {
      m.step()
      rep.publish(
        (p) => p.id === 1,
        (_, msg) => {
          samples.receive(msg)
          count = msg.tracks.length
        },
      )
    }
    return count
  }
  assert.equal(publish(), 8)
  assert.equal(publish(), 1)
  assert.equal(samples.current.size, 8)
  command(m, required(m.members.get(4)), 'stage')
  assert.equal(publish(), 8)
  assert.equal(samples.current.get(4)?.stages, 2)
  m.leave(8)
  publish()
  assert.equal(samples.current.has(8), false)
})
await test('ended and landed tracks stay fixed while a shared deadline still fires', () => {
  const m = room(true),
    p = required(m.members.get(1))
  p.pauseAt = 0.1
  m.active()[0].f.end = 'Impact'
  m.active()[1].f.landed = true
  for (const pilot of m.active().slice(0, 2)) {
    const t = track(pilot),
      view = estimate(t, 20)
    assert.equal(distance(t, view), 0)
    assert.equal(view.stale, false)
  }
  m.rate = 10
  m.step()
  assert.equal(m.rate, 1)
  assert.match(m.reason, /P1.*maneuver/)
  m.step()
  assert.equal(p.pauseAt, undefined)
  assert.equal(p.session.state.f?.t, 0)
})

await test('warp watches closing hulls rather than formation spacing', () => {
  const m = room(true, [], 2)
  const [{ f: a }, { f: b }] = m.active()
  a.pitch = 0
  Object.assign(b, { x: a.x + 30, y: a.y, z: a.z, vx: a.vx, vy: a.vy, vz: a.vz, pitch: 0 })
  const reason = () => blocker(m.active(), m.tick)
  assert.equal(reason(), '')
  b.vx += 10
  assert.equal(reason(), '')
  b.vx = a.vx - 10
  assert.match(reason(), /P1 and P2 · collision course/)
  b.z += 20
  assert.equal(reason(), '')
  b.z = a.z
  b.x = a.x + 300
  assert.equal(reason(), '')
  b.vx = a.vx - 100
  assert.match(reason(), /collision course/)
  b.docked = true
  assert.equal(reason(), '')
})

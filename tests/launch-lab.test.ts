import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Mission, advance, apply, distance, estimate, pilot, track } from '../src/cooperative/model.ts'
import { Feed, Samples, packet, isCommand } from '../src/cooperative/wire.ts'
import { step } from '../src/flight/sim.ts'
import { required } from '../src/required.ts'

function room(orbit = false) {
  const m = new Mission()
  for (let i = 1; i <= 8; i++) m.pilots.set(i, pilot(i))
  m.reset(orbit, [])
  return m
}
await test('all eight launch sites clear terrain and defaults match the production flight', () => {
  const m = room(),
    solo = pilot(1)
  for (let i = 0; i < 1800; i++) {
    m.frame()
    step(solo.f, 1 / 60)
  }
  for (const { f } of m.pilots.values()) {
    assert.ok(!f.end)
    assert.ok(f.peak > 3500)
  }
  assert.deepEqual(track(required(m.pilots.get(1))), track(solo))
})
await test('a boundary on the last ship takes precedence over a burn and a timed stop', () => {
  const m = room(true)
  const first = required(m.pilots.get(1)),
    last = required(m.pilots.get(8))
  first.f.throttle = 1
  first.pauseAt = 1 / 60
  Object.assign(last.f, { x: 0, y: last.f.b.soi - 1, vx: 0, vy: 5000 })
  assert.match(m.blocker(), /P8.*boundary/)
  m.reset(true, [])
  required(m.pilots.get(2)).pauseAt = 0.1
  m.rate = 10
  m.frame()
  assert.equal(m.rate, 1)
  assert.ok(m.tick <= 6)
  assert.match(m.reason, /P2.*maneuver/)
  m.reset(true, [])
  m.rate = 10
  m.frame()
  assert.equal(m.tick, 10)
  required(m.pilots.get(8)).f.throttle = 1
  m.frame()
  assert.equal(m.rate, 1)
  assert.match(m.reason, /P8.*thrust/)
  m.reset(false, [])
  for (const p of m.pilots.values()) p.f.throttle = 0
  assert.match(m.blocker(), /atmosphere/)
})
await test('input replay stages once, and old velocities expire after separation', () => {
  const p = pilot(1),
    before = track(p),
    count = p.f.stages.length
  const input = { seq: 1, steer: 1, throttle: 0.8, stage: true }
  apply(p, input)
  apply(p, input)
  assert.equal(p.f.stages.length, count - 1)
  advance(p, {})
  const now = track(p)
  assert.deepEqual(estimate(now, 0.2, before), estimate(now, 0.2))
  assert.ok(estimate(now, 1).stale)
  assert.equal(distance(estimate(now, 2), estimate(now, 1)), 0)
  assert.ok(!isCommand({ kind: 'reset', run: 0, orbit: true, disabled: ['bogus'] }))
  assert.ok(!isCommand({ kind: 'rate', run: 0, value: 1000 }))
})
await test('lab controls isolate aerodynamic forces, fin response and heat sources', () => {
  const normal = pilot(1),
    off = pilot(1),
    dark = pilot(1)
  for (let i = 0; i < 900; i++) {
    advance(normal, {})
    advance(off, { noAirForces: true, noEntryHeat: true, noFinResponse: true })
    advance(dark, { noExternalHeat: true })
  }
  assert.ok(normal.f.drag > 0 && normal.f.heatFlux > 0)
  assert.equal(off.f.drag, 0)
  assert.equal(off.f.heatFlux, 0)
  assert.ok(normal.f.temperature > dark.f.temperature)
  assert.equal(off.f.peakHeat >= off.f.temperature, true)
  assert.deepEqual(off.f.finState, pilot(1).f.finState)
})

await test('distant deltas preserve the last track, but staging and departures propagate immediately', () => {
  const m = room(true),
    feed = new Feed(),
    samples = new Samples(),
    owner = required(m.pilots.get(1))
  function publish(full = false) {
    const msg = packet(m, owner, 1, 1, full)
    feed.thin(msg)
    samples.receive(msg)
    return msg.tracks.length
  }
  assert.equal(publish(true), 8)
  for (let i = 0; i < 6; i++) m.frame()
  assert.equal(publish(), 1)
  assert.equal(samples.current.size, 8)
  apply(required(m.pilots.get(4)), { seq: 1, steer: 0, throttle: 0, stage: true })
  assert.equal(publish(), 2)
  m.pilots.delete(8)
  publish()
  assert.equal(samples.current.has(8), false)
})

await test('ended and landed pilots stay fixed while the shared warp deadline still fires', () => {
  const m = room(true)
  const p = required(m.pilots.get(1))
  p.pauseAt = 0.1
  p.f.end = 'Impact'
  required(m.pilots.get(2)).f.landed = true
  for (const id of [1, 2]) {
    const t = track(required(m.pilots.get(id)))
    const view = estimate(t, 20)
    assert.equal(distance(t, view), 0)
    assert.equal(view.stale, false)
  }
  m.rate = 10
  m.frame()
  assert.equal(m.rate, 1)
  assert.match(m.reason, /P1.*maneuver/)
  m.frame()
  assert.equal(p.pauseAt, undefined)
  assert.equal(p.f.t, 0)
})

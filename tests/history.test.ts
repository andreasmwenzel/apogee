import { measure, start } from '../src/flight/sim.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSession } from '../src/flight/session.ts'
import { design } from '../src/vehicle/parts.ts'
import { impactDefaults } from '../src/flight/impact-settings.ts'
import { participation, recordMode, type Segment } from '../src/flight/history.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { replay } from '../src/flight/replay.ts'
import { replaySnapshot } from '../src/fleet/registry.ts'

const launch = { type: 'launch', value: { site: 2, config: design() } }
void test('local segments replay accepted controls in order across pauses and checkpoints', () => {
  const segments: Segment[] = []
  const session = createSession({ mode: 'standard', epoch: 670, record: (s) => segments.push(s) })
  assert.ok(session.dispatch(launch))
  const input = { type: 'steer', value: 0.1 }
  assert.ok(session.dispatch(input))
  input.value = 0.2
  session.dispatch(input)
  assert.equal(session.dispatch({ type: 'warp', value: 'bad' }), false)
  session.dispatch({ type: 'pause', value: true })
  session.tick()
  session.dispatch({ type: 'pause', value: false })
  for (let i = 0; i < 700; i++) session.tick()
  session.flushHistory('park')
  assert.ok(segments.length >= 2)
  assert.equal(segments[0].inputs[0].command.value, 0.1)
  assert.equal(segments[0].inputs.length, 4)
  assert.equal(segments[0].start.epoch, 670)
  for (const [i, s] of segments.entries()) {
    assert.equal(s.mode, 'standard')
    if (i) assert.deepEqual(s.start, segments[i - 1].end)
    assert.ok(isCheckpoint(s.start))
    const restored = structuredClone(s)
    const result = replay(restored)
    assert.deepEqual(result.checkpoint, restored.end)
    assert.deepEqual(result.events, restored.events)
  }
  assert.throws(() => replay({ ...segments[0], steps: -1 }), /length/)
})
void test('debug history is local across physics reset, boarding and branches', () => {
  const segments: Segment[] = []
  const session = createSession({ mode: 'standard', record: (s) => segments.push(s) })
  session.dispatch(launch)
  session.tick()
  session.flushHistory('export')
  assert.equal(participation(segments[0].mode, recordMode(session.state)), 'eligible')
  assert.equal(session.dispatch({ type: 'impacts', value: {} }), false)
  assert.equal(recordMode(session.state), 'standard')
  session.dispatch({ type: 'impacts', value: { ...impactDefaults, kick: 8 } })
  session.dispatch({ type: 'impacts', value: impactDefaults })
  assert.equal(participation(segments[0].mode, recordMode(session.state)), 'local-only')
  const checkpoint = session.snapshot()
  assert.ok(isCheckpoint(checkpoint))
  assert.equal(isCheckpoint({ ...checkpoint, mode: 'verified' }), false)
  for (const saved of [checkpoint, replaySnapshot(checkpoint, 200)]) {
    assert.equal(createSession({ checkpoint: saved, mode: 'standard' }).state.mode, 'debug')
  }
  assert.equal(recordMode(createSession().state), 'sandbox')
  assert.equal(participation('sandbox', 'standard'), 'player-reported')
})

void test('a fleet plan establishes a new baseline before execute', () => {
  const base = createSession()
  const f = start(base.state.bodies, 2, design(), false)
  base.state.f = f
  f.y += 95000
  f.throttle = 0
  f.vx = measure(f).circular
  f.vy = 0
  base.tick()
  const segments: Segment[] = []
  const s = createSession({ checkpoint: base.snapshot(), record: (r) => segments.push(r) })
  s.tick()
  assert.ok(s.planMeeting('relay', { at: f.t + 5, prograde: 5, radial: 0, normal: 0, armed: false }))
  assert.ok(s.dispatch({ type: 'execute' }))
  assert.equal(segments[0].boundary, 'rendezvous')
  assert.equal(segments[1].start.flight?.meeting, 'relay')
  for (const segment of segments) assert.deepEqual(replay(segment).checkpoint, segment.end)
})

void test('EVA replay follows changes to camera-relative walking direction', () => {
  const segments: Segment[] = []
  const s = createSession({ record: (r) => segments.push(r) })
  assert.ok(s.dispatch({ type: 'fieldTrip', value: { config: design() } }))
  s.dispatch({ type: 'steer', value: 1 })
  for (const value of [0, Math.PI / 2]) {
    assert.ok(s.dispatch({ type: 'walkBearing', value }))
    for (let i = 0; i < 30; i++) s.tick()
  }
  s.flushHistory('export')
  assert.equal(segments.length, 1)
  assert.deepEqual(replay(segments[0]).checkpoint, segments[0].end)
})

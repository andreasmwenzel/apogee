import assert from 'node:assert/strict'
import test from 'node:test'
import { registry } from '../src/fleet/registry.ts'
import { leaveBlocker, parseSave, rewind, type Save } from '../src/fleet/snapshot.ts'
import { createSession } from '../src/flight/session.ts'
import { model } from '../src/flight/history.ts'
import { design } from '../src/vehicle/parts.ts'
import { laboratory } from '../src/progress/career.ts'
import { required } from '../src/required.ts'

function sample() {
  const fleet = registry(undefined)
  const session = createSession()
  const capture = (operation: string): Save => ({
    system: 'one',
    format: 1,
    mode: 'career',
    model,
    operation,
    workshop: JSON.stringify({ workshops: {}, blueprints: [] }),
    world: {
      fleet: fleet.capture(session),
      offset: 0,
      progress: { best: 0, medals: [], orbits: [], science: 0, lab: laboratory() },
    },
  })
  const pad = capture('pad')
  session.dispatch({ type: 'launch', value: { site: 2, config: design() } })
  fleet.begin('First', session)
  fleet.store(session)
  const launch = capture('segment')
  launch.world.launchSnapshot = pad.operation
  launch.world.segmentSnapshot = launch.operation
  for (let i = 0; i < 120; i++) session.tick()
  const burn = capture('burn')
  return { session, pad, launch, burn }
}
await test('interrupted launch keeps its throttle and epoch, and resumes on the same next tick', () => {
  const { session, burn } = sample()
  const data = parseSave(JSON.stringify(burn), 'one', 'career')
  const fleet = registry(undefined, undefined, undefined, data.world.fleet)
  const restored = createSession({
    checkpoint: required(fleet.entries.find((entry) => entry.id === fleet.active?.id)).checkpoint,
  })
  assert.match(required(leaveBlocker(restored.state.f)), /thrust/)
  restored.dispatch({ type: 'pause', value: true })
  restored.dispatch({ type: 'pause', value: false })
  session.tick()
  restored.tick()
  assert.deepEqual(restored.snapshot(), session.snapshot())
})
await test('a rewind selects an entire immutable world while retaining the newest workshop', () => {
  const { burn, launch, pad } = sample()
  burn.workshop = '{"workshops":{},"blueprints":["design"]}'
  burn.world.progress.lab.level = 3
  const segment = rewind(burn, launch, 'new')
  assert.equal(segment.workshop, burn.workshop)
  assert.equal(segment.world.progress.lab.level, 1)
  assert.equal(segment.world.launchSnapshot, 'pad')
  assert.equal(segment.world.segmentSnapshot, 'segment')
  assert.equal(segment.world.fleet.clock, 0)
  assert.equal(rewind(segment, pad, 'again').world.fleet.entries.length, 0)
  assert.equal(burn.world.progress.lab.level, 3)
  assert.ok(burn.world.fleet.clock > 0)
  assert.throws(() => rewind(segment, { ...pad, system: 'elsewhere' }, 'invalid'))
})
await test('reject a corrupted fleet as one unit before replacing any ship', () => {
  const { burn } = sample()
  function reject(change: (save: Save) => void) {
    const candidate = structuredClone(burn)
    change(candidate)
    assert.throws(() => parseSave(JSON.stringify(candidate), 'one', 'career'))
  }
  reject((s) => s.world.fleet.entries.push(s.world.fleet.entries[0]))
  reject((s) => (s.world.fleet.active = 'lost'))
  reject((s) => s.world.fleet.clock++)
  reject((s) => (s.world.fleet.entries[0].checkpoint.flight.stages[0].fuel = -1))
  reject((s) => (s.world.launchSnapshot = ''))
  reject((s) => (s.mode = 'sandbox'))
  reject((s) => (s.world.offset = NaN))
  assert.ok(parseSave(JSON.stringify(burn), 'one', 'career'))
})

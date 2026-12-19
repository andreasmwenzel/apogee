import { impactDefaults } from '../src/flight/impact-settings.ts'
import { beginVisit, endVisit } from '../src/cooperative/handoff.ts'
import { HostFlight, restore } from '../src/cooperative/host.ts'
import { fingerprint, catchUp, roomProof } from '../src/cooperative/transfer.ts'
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

await test('a visit preserves both targets and the next tick of each powered flight, even across another visit', () => {
  const { session, pad, launch, burn } = sample()
  burn.world.launchSnapshot = pad.operation
  burn.world.segmentSnapshot = launch.operation
  const enter = (head: Save, ...targets: Save[]) =>
    beginVisit('one', 'owner', 'Jo', {
      json: JSON.stringify(head),
      targets: targets.map((save) => JSON.stringify(save)),
    })
  const hosted = enter(burn, pad, launch)
  const room = restore(hosted.current)
  const tick = room.tick
  session.tick()
  session.dispatch({ type: 'throttle', value: 0.7 })
  session.tick()
  const packet = {
    tick: tick + 2,
    inputs: [{ tick: tick + 1, command: { type: 'throttle', value: 0.7 } }],
    proof: fingerprint([session.snapshot()]),
  }
  catchUp(room, packet, 'pilot')
  assert.equal(roomProof(room), packet.proof)
  assert.throws(() => catchUp(room, { ...packet, inputs: [], proof: 'bad' }, 'fleet'), /diverged/)
  assert.throws(() => catchUp(room, packet, 'pilot'), /Unordered/)
  const pilot = required(hosted.current.seats[0])
  pilot.checkpoint = session.snapshot()
  hosted.current.tick = room.tick
  hosted.current.seats.push({
    ...pilot,
    pilot: 'guest',
    name: 'Sol',
    ship: 'Guest ship',
    vessel: hosted.current.next++,
  })
  const [before, segment, head] = endVisit(hosted)
  assert.equal(head.world.launchSnapshot, before.operation)
  assert.equal(head.world.segmentSnapshot, segment.operation)
  assert.equal(head.world.fleet.active, segment.world.fleet.active)
  assert.equal(head.workshop, burn.workshop)
  const fleet = registry(undefined, undefined, undefined, head.world.fleet)
  for (let n = 0; n < 12; n++) session.tick()
  const local = fleet.capture(session)
  const visitor = required(local.entries.find((e) => e.visitor?.pilot === 'guest'))
  assert.equal(visitor.unattended, true)
  assert.equal(visitor.checkpoint.flight.throttle, 0.7)
  assert.equal(visitor.checkpoint.flight.t, session.state.f?.t)
  head.world.fleet = local
  const next = enter(head, before, segment)
  assert.equal(next.current.seats[1].pilot, 'guest')
  assert.equal(next.current.seats[1].checkpoint.flight?.t, session.state.f?.t)
  const again = required(endVisit(next).at(-1))
  assert.equal(again.world.fleet.entries[1].id, visitor.id)
})

await test('parked visitors stay in the fleet and occupy a seat only when they return', () => {
  const { burn } = sample()
  const fleet = burn.world.fleet
  const ship = required(fleet.entries[0])
  for (let i = 2; i <= 12; i++) {
    const parked = structuredClone(ship)
    parked.id = 'parked' + i
    parked.number = i
    parked.visitor = { pilot: 'pilot' + i, name: 'Guest' }
    parked.mode = 'surface'
    parked.checkpoint.flight.throttle = 0
    parked.checkpoint.flight.thrust = 0
    fleet.entries.push(parked)
  }
  fleet.serial = 12
  const room = beginVisit('one', 'owner', 'Jo', { json: JSON.stringify(burn), targets: [] })
  assert.equal(room.current.seats.length, 1)
  const restored = required(endVisit(room).at(-1))
  assert.equal(restored.world.fleet.entries.filter((e) => e.visitor).length, 11)
  const session = new HostFlight('one', room.epoch, async () => {}, room, true)
  session.connect('pilot8', 'Guest', false, () => {})
  assert.equal(session.snapshot().current.seats[1].vessel, 8)
})

await test('developer settings follow an empty pad through a visit, and cannot enter an ordinary save', () => {
  const { pad, burn } = sample()
  pad.mode = 'sandbox'
  pad.world.impacts = { ...impactDefaults, kick: 11 }
  const json = JSON.stringify(pad)
  assert.throws(() => parseSave(json, 'one', 'sandbox'))
  assert.throws(() => beginVisit('one', 'owner', 'Jo', { json, targets: [] }))
  const room = beginVisit('one', 'owner', 'Jo', { json, targets: [] }, true)
  assert.deepEqual(room.current.impacts, pad.world.impacts)
  const f = new HostFlight('one', room.epoch, async () => {}, room, false, false, true)
  assert.deepEqual(f.room.impacts, pad.world.impacts)
  const value = { ...impactDefaults, kick: 13 }
  catchUp(
    f.room,
    { inputs: [{ tick: f.room.tick, command: { type: 'impacts', value } }], tick: f.room.tick, proof: '' },
    'none',
  )
  const back = required(endVisit(f.snapshot()).at(-1))
  assert.deepEqual(back.world.impacts, value)
  const ordinary = restore(
    beginVisit('one', 'owner', 'Jo', { json: JSON.stringify(burn), targets: [] }).current,
  )
  assert.throws(() =>
    catchUp(
      ordinary,
      {
        inputs: [{ tick: ordinary.tick, command: { type: 'impacts', value } }],
        tick: ordinary.tick,
        proof: '',
      },
      'none',
    ),
  )
  burn.world.fleet.entries[0].checkpoint.flight.impacts = value
  assert.throws(() => parseSave(JSON.stringify(burn), 'one', 'career', true))
})

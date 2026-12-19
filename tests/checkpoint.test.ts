import assert from 'node:assert/strict'
import test from 'node:test'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { impactDefaults } from '../src/flight/impact-settings.ts'
import { packCapacity } from '../src/flight/eva.ts'
import { partOf } from '../src/vehicle/assembly.ts'
import { defaults, type Slot } from '../src/vehicle/catalog.ts'

await test('extra save fields cannot replace runtime bodies or inject a live flight', () => {
  const checkpoint: unknown = { ...createSession().snapshot(), bodies: [], f: { phase: 'Ascent' } }
  assert.ok(isCheckpoint(checkpoint))
  const { state } = createSession({ checkpoint })
  assert.equal(state.f, null)
  assert.equal(state.bodies[2].name, 'Terra')
})

await test('a field survey inherits pad physics and keeps them on restore', () => {
  const s = createSession()
  const value = { ...impactDefaults, kick: 9 }
  assert.ok(s.dispatch({ type: 'impacts', value }))
  assert.ok(s.dispatch({ type: 'fieldTrip', value: { config: defaults } }))
  assert.deepEqual(s.state.f?.impacts, value)
  assert.deepEqual(createSession({ checkpoint: s.snapshot() }).state.f?.impacts, value)
})

await test('a field trip from before translation controls and powered EVA restores safely', () => {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'fieldTrip', value: { config: defaults } }))
  const saved = s.snapshot()
  assert.ok(saved.flight)
  delete saved.lift
  delete saved.slide
  delete saved.surge
  delete saved.heave
  saved.flight.walk = { x: 3, z: 1, fuel: 12 }
  const data: unknown = JSON.parse(JSON.stringify(saved))
  assert.ok(isCheckpoint(data))
  const replay = createSession({ checkpoint: data })
  replay.tick()
  assert.equal(replay.state.slide, 0)
  assert.equal(replay.state.f?.walk?.propellant, packCapacity / 2)
  assert.equal(replay.state.f?.walk?.rcs, false)
})

await test('version 1 readers can open new snapshots without starting a countdown', () => {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: defaults } }))
  const saved: Record<string, unknown> = { ...s.snapshot() }
  assert.equal(saved.count, 0)
  assert.equal(saved.pending, undefined)
  delete saved.count
  assert.ok(isCheckpoint(saved))
  assert.ok(createSession({ checkpoint: saved }).state.f)
})

await test('corrupt body references, stage data and maneuver chains cannot enter a session from storage', () => {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: defaults } }))
  const snapshot = s.snapshot()
  assert.ok(snapshot.flight && isCheckpoint(snapshot))
  for (const change of [
    { body: -1 },
    { stages: [{ ...snapshot.flight.stages[0], fuel: 'full' }] },
    { node: { at: 1, radial: 1, normal: 0, prograde: 0, next: {} } },
  ]) {
    assert.equal(isCheckpoint({ ...snapshot, flight: { ...snapshot.flight, ...change } }), false)
  }
})

await test('version 1 body IDs still resolve to the same worlds', () => {
  const { bodies } = createSession().state
  const worlds = [
    'Sol',
    'Vesper',
    'Terra',
    'Ares',
    'Zephyr',
    'Nix',
    'Selene',
    'Ember',
    'Frost',
    'Pico',
    'Saffron',
    'Cirrus',
    'Iolet',
    'Echo',
  ]
  for (const [id, name] of worlds.entries()) {
    assert.equal(bodies[id]?.id, id)
    assert.equal(bodies[id]?.name, name, `Saved body ${id} must resolve to ${name}. Append new worlds.`)
  }
})

await test('version 1 part indices still resolve to the same hardware', () => {
  function check(slot: Slot, names: string[]) {
    for (const [index, name] of names.entries()) {
      assert.equal(
        partOf({ slot, index })?.name,
        name,
        `Saved ${slot} ${index} must resolve to ${name}. Append new parts.`,
      )
    }
  }
  check('pod', ['Scout', 'Relay', 'Orion', 'Pico', 'Pioneer', 'Odyssey', 'Quasar', 'Nomad', 'Freight probe'])
  const names = ['Meridian', 'Firefly', 'Argon', 'Artemis', 'Pulsar', 'Eclipse', 'Halo', 'Wisp', 'Vela']
  check('tank', [
    'T-36',
    'T-64',
    'T-96',
    'T-12',
    'T-24',
    'T-48',
    'T-80',
    'T-120',
    'T-6',
    'T-9',
    ...names.map((name) => name + ' tank'),
    'Glint tank',
  ])
  check('engine', [
    'Swift',
    'Vector',
    'Titan',
    'Midge',
    'Peregrine',
    'Aurora',
    'Trident',
    'Atlas',
    'Tempest',
    'Kite',
    'Kestrel',
    ...names,
    'Glint',
  ])
  check('boost', ['Bare core', 'B-18', 'Heavy 32', 'Spark 8', 'B-24', 'Heavy 40', 'Colossus'])
  check('fins', ['Clean', 'Swept', 'Delta', 'Canard', 'Vector wing', 'Strake', 'Glider'])
  check('separator', ['Inline separator', 'Radial separator', 'Light separator', 'Tapered separator'])
  check('chute', ['Parachute', 'Drogue', 'Radial parachute', 'Stage parachute'])
  check('utility', [
    'Survey camera',
    'Relay dish',
    'Solar wing',
    'Flight recorder',
    'Science bay',
    'Rangefinder',
    'Beacon',
    'Radiator',
    'Antenna',
    'Ore scanner',
    'Battery bank',
    'Cargo case',
    'Puff RCS',
    'Surge RCS',
    'Axis reaction wheel',
    'Gyro reaction wheel',
  ])
})

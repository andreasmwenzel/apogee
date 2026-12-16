import assert from 'node:assert/strict'
import test from 'node:test'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { packCapacity } from '../src/flight/eva.ts'
import { defaults } from '../src/vehicle/parts.ts'

await test('extra save fields cannot replace runtime bodies or inject a live flight', () => {
  const checkpoint: unknown = { ...createSession().snapshot(), bodies: [], f: { phase: 'Ascent' } }
  assert.ok(isCheckpoint(checkpoint))
  const { state } = createSession({ checkpoint })
  assert.equal(state.f, null)
  assert.equal(state.bodies[2].name, 'Terra')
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

await test('corrupt body references, stage data and maneuver chains cannot enter a session from storage', () => {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: defaults } }))
  for (let i = 0; i < 180; i++) s.tick()
  const snapshot = s.snapshot()
  assert.ok(snapshot.flight && isCheckpoint(snapshot))
  for (const change of [
    { body: -1 },
    { transfer: { target: 100, leg: 'Wait' } },
    { stages: [{ ...snapshot.flight.stages[0], fuel: 'full' }] },
    { node: { at: 1, radial: 1, normal: 0, prograde: 0, next: {} } },
  ]) {
    assert.equal(isCheckpoint({ ...snapshot, flight: { ...snapshot.flight, ...change } }), false)
  }
})

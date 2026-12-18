import assert from 'node:assert/strict'
import test from 'node:test'
import { readBlueprint, writeBlueprint } from '../src/vehicle/blueprint.ts'
import { compile } from '../src/vehicle/assembly.ts'
import { command } from './harness/launch/mission.ts'
import { Scenario } from './harness/scenarios/run.ts'
import { connectModules } from './harness/scenarios/connections.ts'
import { catalog, pair } from './harness/scenarios/catalog.ts'
import { required } from '../src/required.ts'

void test('every scenario launches exportable ships through the flight compiler', () => {
  for (const item of catalog) {
    const run = new Scenario(item.setup)
    for (const [name, { flight }] of run.actors) {
      const file = writeBlueprint(name, flight.config)
      assert.deepEqual(compile(readBlueprint(file).config), flight.stages, item.id + ' ' + name)
    }
  }
})

void test('a shared recipe creates independent actors and can only be triggered once by the host', () => {
  const run = new Scenario(pair)
  const wing = required(run.actors.get('wing'))
  command(run.room, wing.pilot, 'triggerScenario')
  run.step()
  assert.ok(run.room.scenario?.armed)
  const events: number[] = []
  run.at(3, () => events.push(run.room.tick))
  run.at(3, () => run.trigger())
  run.room.rate = 4
  run.step()
  assert.deepEqual(events, [3])
  assert.equal(run.host.ack, 1)
  run.room.input(run.host, { seq: 2, command: { type: 'throttle', value: 0.5 } })
  assert.equal(run.host.session.state.f?.throttle, 0.5)
  assert.throws(() => run.at(3, () => {}))
  run.trigger()
  run.step()
  assert.equal(run.room.debris.field(run.room.active()).size, 8)
  assert.equal(run.room.scenario?.remaining, 0)
  assert.notEqual(wing.flight, run.host.session.state.f)
})

void test('named joints allow forward references and reject broken or cyclic assemblies', () => {
  const spine = { name: 'spine', separator: 0 }
  const wing = { name: 'wing', parent: 'spine', separator: 1 }
  assert.deepEqual(
    connectModules([wing, spine]).map((m) => m.parent),
    [1, -1],
  )
  assert.throws(() => connectModules([wing]), /Unknown parent/)
  assert.throws(() => connectModules([wing, wing]), /Duplicate/)
  assert.throws(() => connectModules([wing, { ...spine, parent: 'wing' }]), /Cycle/)
})

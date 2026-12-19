import { assembleAt } from '../src/vehicle/attachment.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fit, mount } from './assembly-helpers.ts'
import { parts, emptyDesign, design } from '../src/vehicle/parts.ts'
import { installedParts, setTankFill } from '../src/vehicle/inspection.ts'
import { connect } from '../src/vehicle/plumbing.ts'
import { start, system, stage, step } from '../src/flight/sim.ts'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { readings } from '../src/ui/inspection/model.ts'
import { required } from '../src/required.ts'

const motor = parts.engine[1]
const core = fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[0]), motor)
const tanks = mount(core, parts.tank[3], { host: 1, at: 0.5, angle: Math.PI / 2 }, 2)
const craft = fit(mount(tanks, motor, { host: 1, branch: 0 }), parts.separator[1])
await test('An individual load overrides symmetry and survives a design and flight round trip', () => {
  const both = required(setTankFill(craft, '1-0-0', 32, true))
  const one = required(setTankFill(both, '1-0-1', 0, false))
  const config = design(JSON.parse(JSON.stringify(required(setTankFill(one, '1', 76, false)))))
  assert.deepEqual(
    installedParts(config)
      .filter((i) => i.port != null)
      .map((i) => i.fill),
    [76, 32, 0],
  )
  assert.equal(setTankFill(config, '1', 101, true), undefined)
  assert.equal(setTankFill(config, '0', 50, true), undefined)
  assert.deepEqual(both.nodes[1].sides[0].fills, [32, 32])
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config } }))
  const checkpoint: unknown = JSON.parse(JSON.stringify(s.snapshot()))
  assert.ok(isCheckpoint(checkpoint) && checkpoint.flight)
  assert.deepEqual(
    checkpoint.flight.stages[0].tanks?.map((t) => t.fuel),
    [3840, 0],
  )
  assert.equal(checkpoint.flight.stages[1].fuel, 27360)
  assert.deepEqual(createSession({ checkpoint }).snapshot(), s.snapshot())
})
await test('Inspecting live routes explains blocked flow, active engines and separation without changing fuel', () => {
  const config = required(connect(craft, craft.nodes, 1, 0, true))
  const f = start(system(), 2, config, false)
  const inspect = (key: string) => {
    const items = installedParts(config, f.stages.length)
    return readings(required(items.find((i) => i.key === key)), items, config, f)
  }
  f.throttle = 0
  assert.equal(inspect('1-0-0').routes[0][1], 'Target full')
  f.throttle = 0.75
  const before = structuredClone(f.stages)
  assert.equal(inspect('1').routes.length, 2)
  assert.equal(inspect('1').routes[0][1], '199 kg/s')
  assert.equal(inspect('1-0-0-engine').specs[0][1], 'Firing')
  assert.deepEqual(f.stages, before)
  step(f, 1 / 60)
  assert.ok(inspect('1-0-0').fuel < 12000)
  assert.equal(inspect('1').fuel, 36000)
  stage(f)
  assert.equal(inspect('1').routes.length, 0)
  assert.equal(
    installedParts(config, 1).some((t) => t.j >= 0),
    false,
  )
})
await test('A disconnected outlet stays visible on a surviving source', () => {
  const config = required(connect(craft, craft.nodes, 0, 1, false))
  const f = start(system(), 2, config, false)
  stage(f)
  const items = installedParts(config, 1)
  const data = readings(required(items.find((i) => i.key === '1')), items, config, f)
  assert.equal(data.routes[0][1], 'Disconnected')
  assert.equal(data.specs[0][1], '25 kg')
})

await test('A fin that survives losing its sibling still reports its own temperature', () => {
  const config = mount(core, parts.fins[1], { host: 1, at: 0, angle: 0 }, 2)
  const f = start(system(), 2, config, false)
  const fin = config.nodes[1].sides[0]
  fin.copies = 1
  fin.ids = ['1-0-1']
  required(f.finState)['1-0-1'].temperature = 420
  const items = installedParts(config)
  const survivor = required(items.find((i) => i.part.slot === 'fins'))
  assert.equal(survivor.key, '1-0-1')
  assert.ok(
    readings(survivor, items, config, f).specs.some(
      ([key, value]) => key === 'Temperature' && value === '420 K',
    ),
  )
})
await test('A tank moved between centerline and symmetry keeps its load through a reload', () => {
  const source = required(setTankFill(core, '1', 40, false))
  const side = required(
    assembleAt(core, parts.tank[0], { host: 1, at: 0.5, angle: 1 }, 2, { part: source.nodes[1] }),
  )
  const pair = required(design(side).nodes)[1].sides[0]
  assert.deepEqual(pair.fills, [40, 40])
  const promoted = required(assembleAt(core, parts.tank[0], { insert: 3 }, 1, { part: pair }))
  assert.deepEqual(required(design(promoted).nodes)[3].fills, [40])
})

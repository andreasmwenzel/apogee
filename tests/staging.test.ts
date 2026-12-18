import { insertStage, fit, mount, testCore } from './assembly-helpers.ts'
import { required } from '../src/required.ts'
import type { StageAction, StageMove, Reorder } from '../src/vehicle/staging.ts'
import type { Design } from '../src/vehicle/parts.ts'
import { installedParts } from '../src/vehicle/inspection.ts'
import { readings } from '../src/ui/inspection/model.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession, type Session } from '../src/flight/session.ts'
import { stats } from '../src/flight/propulsion.ts'
import { unlocked } from '../src/progress/program.ts'
import { build, complete, defaults, design, install, parts } from '../src/vehicle/parts.ts'
import { drop, problem, removeSeparator } from '../src/vehicle/assembly.ts'
import { editStaging, stageSequence, stageHardware, sequenceKey } from '../src/vehicle/staging.ts'

const [ring, radial, light] = parts.separator
const [pack] = parts.chute
const core = testCore()
const recovery = fit(fit(core, pack), ring)
const serial = fit(insertStage(core, parts.tank[17], parts.engine[18]), ring)
const later = (index: number) => ({ index, direction: 1 })
function fly(config: Design) {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config, auto: false } }))
  return s
}
function restore(s: Session) {
  const checkpoint: unknown = JSON.parse(JSON.stringify(s.snapshot()))
  assert.ok(isCheckpoint(checkpoint))
  return createSession({ checkpoint })
}

await test('one booster per mount, with grouped ignition and separation at every symmetry setting', () => {
  const point = { host: 1, angle: 0.7, at: 0.5 }
  for (const booster of parts.boost.slice(1)) {
    for (const copies of [1, 2, 4]) {
      const c = fit(mount(core, booster, point, copies), radial)
      const first = mount(core, radial, point, copies)
      assert.deepEqual(fit(design(first), booster), c)
      assert.deepEqual(design(JSON.parse(JSON.stringify(c))), c)
      const [group] = build(c)
      assert.equal(group.copies, copies)
      assert.equal(group.dry, (booster.dry + radial.dry) * copies)
      assert.equal(group.full, booster.fuel * copies)
      assert.equal(group.force, booster.force * copies)
      const items = installedParts(c)
      const motors = items.filter((item) => item.part === booster)
      assert.equal(motors.length, copies)
      assert.equal(items.filter((item) => item.part === radial).length, copies)
      const s = restore(fly(c))
      const f = required(s.state.f)
      assert.equal(readings(motors[0], items, c, f).fuel, booster.fuel)
      assert.ok(s.dispatch({ type: 'stage' }))
      assert.equal(f.stages.length, 1)
      assert.equal(stats(f.stages).mass, stats(build(core)).mass)
    }
  }
})
await test('radial separators accept tanks before engines and release the full symmetry group', () => {
  for (const copies of [1, 2, 4]) {
    const point = { host: 1, angle: 1.3, at: 0.35 }
    const open = mount(core, radial, point, copies)
    assert.ok(!complete(open))
    assert.deepEqual(removeSeparator(open, 1, 0).nodes, core.nodes)
    const tanks = fit(design(open), parts.tank[8])
    assert.equal(problem(tanks), 'Side tanks need engines')
    const finished = fit(tanks, parts.engine[9])
    const reverse = fit(fit(mount(core, parts.tank[8], point, copies), parts.engine[9]), radial)
    assert.deepEqual(finished, reverse)
    const s = fly(finished)
    const f = required(s.state.f)
    assert.equal(f.stages[0].copies, copies)
    assert.ok(s.dispatch({ type: 'stage' }))
    assert.equal(f.stages.length, 1)
    assert.equal(stats(f.stages).mass, stats(build(core)).mass)
  }
})

await test('joint types, tier gates, dry mass and saved drafts track installed hardware', () => {
  assert.deepEqual(
    parts.separator.map((p) => p.tier),
    [2, 3, 4],
  )
  assert.ok(complete(core))
  assert.equal(install(core, radial)?.nodes?.[1].sides[0].slot, 'separator')
  assert.equal(install(recovery, pack), undefined)
  assert.equal(problem(removeSeparator(serial, 2)), 'Needs inline separator')
  assert.ok(complete(design(removeSeparator(recovery, 0))))
  assert.ok(!unlocked(serial, 1) && unlocked(serial, 2))
  assert.ok(!unlocked(fit(core, light), 3))
  const boosters = mount(serial, parts.boost[3], { host: 3, angle: 0, at: 0.5 }, 4)
  assert.equal(problem(boosters), 'Needs radial separator')
  const full = fit(boosters, radial)
  assert.ok(complete(full) && unlocked(full, 3))
  assert.equal(build(full)[0].dry, 4 * parts.boost[3].dry + 4 * radial.dry)
  assert.equal(build(full)[1].dry, parts.tank[8].dry + parts.engine[9].dry + ring.dry)
  assert.deepEqual(design(JSON.parse(JSON.stringify(full))), full)
  assert.equal(stats(build(recovery)).mass - stats(build(core)).mass, pack.dry + ring.dry)
  assert.ok(!required(fly(drop(recovery, 0, 0)).state.f).parachute)
})

await test('old designs retain existing release joints and removal survives reload', () => {
  const old = removeSeparator(serial, 2)
  delete old.joints
  const saved = design(old)
  assert.ok(complete(saved) && unlocked(saved, 1))
  assert.equal(build(saved)[0].dry, build(serial)[0].dry - ring.dry)
  assert.ok(!complete(design(removeSeparator(saved, 2))))
  const checkpoint = fly(core).snapshot()
  const { parachute: _pack, chuteArmed: _armed, ...legacy } = required(checkpoint.flight)
  const oldSave = { ...checkpoint, flight: legacy }
  assert.ok(isCheckpoint(oldSave))
  assert.ok(createSession({ checkpoint: oldSave }).state.f?.parachute)
})

await test('manual split ignition coasts across a checkpoint and locks prevent repeated separation', () => {
  const split = editStaging(serial, later(1))
  assert.ok(!serial.nodes[2].split)
  let s = fly(design(split))
  for (let i = 0; i < 60; i++) s.tick()
  assert.ok(s.dispatch({ type: 'stageLock' }))
  assert.equal(s.dispatch({ type: 'stage' }), false)
  assert.ok(s.dispatch({ type: 'stageLock' }))
  assert.ok(s.dispatch({ type: 'stage' }))
  s = restore(s)
  const f = required(s.state.f)
  const fuel = f.stages[0].fuel
  s.tick()
  assert.equal(f.thrust, 0)
  assert.equal(f.stages[0].fuel, fuel)
  assert.equal(stageSequence(f)[0][0].kind, 'ignite')
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.ok(required(f.thrust) > 0 && f.stages[0].fuel < fuel)
  assert.equal(s.dispatch({ type: 'stage' }), false)
})

await test('in-flight edits affect only pending actions on this vessel', () => {
  const c = fit(fit(core, parts.boost[1]), radial)
  const delayed = editStaging(editStaging(c, later(1)), later(1))
  const s = fly(delayed)
  const f = required(s.state.f)
  const fuel = f.stages[1].fuel
  s.tick()
  assert.equal(f.stages[1].fuel, fuel)
  assert.ok(s.dispatch({ type: 'staging', value: { index: 1, direction: -1 } }))
  assert.equal(s.dispatch({ type: 'staging', value: { index: 1, direction: -1 } }), false)
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.equal(f.stages.length, 2)
  assert.ok(f.stages[1].fuel < fuel)
  assert.equal(s.dispatch({ type: 'staging', value: later(1) }), false)
  assert.deepEqual(f.config, delayed)
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.equal(f.stages.length, 1)
})

await test('pod and pack stage independently, including under thrust and without an atmosphere', () => {
  const bare = fly(mount(core, ring, { host: 0 }))
  const f = required(bare.state.f)
  Object.assign(f, { pitch: 0.6, rate: 0.4, vy: 140, y: f.b.R + 1000 })
  assert.ok(bare.dispatch({ type: 'stage' }))
  assert.deepEqual([f.pitch, f.rate, f.vy, f.throttle, f.guidance], [0.6, 0.4, 140, 0, undefined])
  assert.equal(stats(f.stages).mass, parts.pod[0].dry)
  assert.ok(f.capsule && !bare.dispatch({ type: 'stage' }))
  assert.ok(bare.dispatch({ type: 'steer', value: 1 }))
  const intact = fit(core, pack)
  assert.ok(complete(intact))
  const s = fly(intact)
  const ship = required(s.state.f)
  Object.assign(ship, { y: ship.b.R + ship.b.H + 1000, vy: -20, throttle: 0 })
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.ok(!ship.capsule && ship.chuteDeployed && !ship.chute && !ship.drag)
  assert.equal(stats(ship.stages).mass, stats(build(intact)).mass)
  assert.equal(s.dispatch({ type: 'stage' }), false)
})

await test('chute can fire before, with, or after the pod separator', () => {
  const together = editStaging(recovery, { index: 0, direction: -1 })
  const before = editStaging(together, { index: 0, direction: -1 })
  for (const [config, first] of [
    [recovery, ['drop']],
    [together, ['drop', 'deploy']],
    [before, ['deploy']],
  ] satisfies [Design, string[]][]) {
    const s = fly(design(config))
    const f = required(s.state.f)
    assert.deepEqual(
      stageSequence(f)[0].map((a) => a.kind),
      first,
    )
    assert.ok(s.dispatch({ type: 'stage' }))
    assert.equal(!!f.capsule, first.includes('drop'))
    assert.equal(f.chuteDeployed, first.includes('deploy'))
    if (first.length === 1) assert.ok(s.dispatch({ type: 'stage' }))
    assert.ok(f.capsule && f.chuteDeployed)
    assert.equal(restore(s).dispatch({ type: 'stage' }), false)
  }
})

await test('canopy opens in airflow, tears under excessive pressure, and carries fixed area across masses', () => {
  const releases = []
  for (const speed of [90, 250]) {
    for (const c of [recovery, fit(core, pack)]) {
      let s = fly(c)
      Object.assign(required(s.state.f), { throttle: 0, y: required(s.state.f).b.R + 1200, vy: -speed })
      if (c === recovery) assert.ok(s.dispatch({ type: 'stage' }))
      else required(s.state.f).stages[0].fuel = 0
      assert.ok(s.dispatch({ type: 'stage' }))
      for (let i = 0; i < 15; i++) s.tick()
      s = restore(s)
      const f = required(s.state.f)
      assert.ok(!s.dispatch({ type: 'stage' }))
      if (speed === 250) {
        assert.ok(f.chuteTorn && !f.chute)
        continue
      }
      assert.ok(f.chute != null && f.chute > 0 && f.chute < 1)
      for (let i = 0; i < 15000 && !f.landed && !f.end; i++) s.tick()
      assert.equal(f.chute, 1)
      releases.push(f)
    }
  }
  assert.ok(releases[0].landed && required(releases[0].touchdown).speed < 8)
  assert.ok(releases[1].landed && releases[1].capsule)
  assert.deepEqual(
    required(releases[1].touchdown?.damage).map((d) => d.name),
    ['Kite', 'T-6'],
  )
})

await test('a parachute on an intact stack can stage ahead of the boosters or together with them', () => {
  const intact = fit(fit(fit(core, pack), parts.boost[1]), radial)
  const earlier = { index: 0, direction: -1 }
  const combined = editStaging(intact, earlier)
  const first = editStaging(combined, earlier)
  for (const config of [combined, first]) {
    const s = restore(fly(design(config)))
    const f = required(s.state.f)
    assert.ok(s.dispatch({ type: 'stage' }))
    assert.ok(f.chuteDeployed && !f.capsule)
    assert.equal(f.stages.length, config === combined ? 1 : 2)
    if (config === first) assert.ok(s.dispatch({ type: 'stage' }))
    assert.equal(stageSequence(f).length, 0)
  }
})

const preflight = (config: Design) => stageSequence({ stages: build(config), ...stageHardware(config) }, true)
const drag = (groups: StageAction[][], from: number, to: number, id?: string, join = false) => ({
  sequence: sequenceKey(groups),
  from,
  to,
  id,
  join,
})
const order = (s: Session) => sequenceKey(stageSequence(required(s.state.f)))

await test('a VAB drag moves an entire stage, survives a blueprint reload and fires the selected upper joint', () => {
  const config = fit(fit(serial, parts.boost[1]), radial)
  const groups = preflight(config)
  assert.equal(sequenceKey(groups), 'i3+i2/d2/d1+i1')
  assert.equal(editStaging(config, drag(groups, 0, 3)), config)
  const moved = design(editStaging(config, drag(groups, 2, 1)))
  assert.equal(sequenceKey(preflight(moved)), 'i3+i2/d1+i1/d2')
  const s = fly(moved)
  const f = required(s.state.f)
  assert.equal(order(s), 'd1+i1/d2')
  assert.equal(stageSequence(f)[0][0].releases, 2)
  assert.ok(stageSequence(f)[1][0].skipped)
  const fuel = f.stages[2].fuel
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.equal(f.stages.length, 1)
  assert.equal(order(s), '')
  s.tick()
  assert.ok(f.stages[0].fuel < fuel)
  assert.equal(sequenceKey(preflight(config)), 'i3+i2/d2/d1+i1')
})

await test('in-flight drag can arm a covered engine or split ignition without firing it', () => {
  let s = fly(serial)
  const apply = (value: StageMove) => s.dispatch({ type: 'staging', value })
  const f = required(s.state.f)
  const split = drag(stageSequence(f), 0, 1, 'i1')
  assert.ok(apply(split))
  assert.equal(order(s), 'd1/i1')
  assert.ok(!apply(split))
  assert.ok(apply(drag(stageSequence(f), 1, 0)))
  assert.equal(order(s), 'i1/d1')
  assert.ok(stageSequence(f)[0][0].covered)
  assert.ok(!f.stages[1].armed)
  const fuel = f.stages[1].fuel
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.ok(f.stages[1].armed)
  assert.equal(f.stages[1].fuel, fuel)
  s = restore(s)
  assert.equal(order(s), 'd1')
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.ok(required(s.state.f).stages[0].fuel < fuel)
  assert.equal(order(s), '')
  assert.equal(sequenceKey(preflight(required(s.state.f).config)), 'i2/d1+i1')
})

await test('skipped hardware cannot pull a later chute into a different group or accept a stale drop', () => {
  const vehicle = fit(fit(fit(serial, pack), ring), parts.chute[1])
  let s = fly(vehicle)
  assert.equal(order(s), 'd1+i1/d0/c1/c0')
  const move = drag(stageSequence(required(s.state.f)), 0, 2, undefined, true)
  assert.ok(s.dispatch({ type: 'staging', value: move }))
  assert.equal(order(s), 'd0/c1+d1+i1/c0')
  const stale = drag(stageSequence(required(s.state.f)), 2, 1)
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.ok(required(s.state.f).capsule)
  assert.equal(order(s), 'c1/c0')
  assert.equal(s.dispatch({ type: 'staging', value: stale }), false)
  s = restore(s)
  assert.ok(
    s.dispatch({ type: 'staging', value: drag(stageSequence(required(s.state.f)), 1, 0, 'c0', true) }),
  )
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.ok(required(s.state.f).chutes.every((p) => p.deployed))
})

await test('empty stages persist through reload, take one action from a group and can be removed', () => {
  const change = (config: Design, value: Reorder) =>
    design(editStaging(config, { sequence: sequenceKey(preflight(config)), ...value }))
  let config = change(serial, { insert: 2 })
  assert.equal(sequenceKey(preflight(config)), 'i2/d1+i1/-')
  config = change(config, { insert: 1 })
  assert.equal(sequenceKey(preflight(config)), 'i2/-/d1+i1/-')
  config = change(config, { from: 2, id: 'i1', to: 3, join: true })
  assert.equal(sequenceKey(preflight(config)), 'i2/-/d1/i1')
  config = change(config, { remove: 1 })
  assert.equal(sequenceKey(preflight(config)), 'i2/d1/i1')
  config = change(config, { from: 2, id: 'i1', to: 1, join: true })
  assert.equal(sequenceKey(preflight(config)), 'i2/d1+i1')
  const signature = sequenceKey(preflight(config))
  for (const value of [
    { remove: 1 },
    { insert: 0 },
    { insert: 3 },
    { insert: 1.5 },
    { insert: 1, sequence: 'old' },
  ])
    assert.equal(editStaging(config, { sequence: signature, ...value }), config)
})

await test('in-flight slots at both ends never consume Space or replay spent actions', () => {
  let s = fly(recovery)
  const change = (value: Reorder) => s.dispatch({ type: 'staging', value: { sequence: order(s), ...value } })
  assert.ok(change({ insert: 0 }))
  assert.ok(change({ insert: 3 }))
  s = restore(s)
  assert.equal(order(s), '-/d0/c0/-')
  assert.ok(change({ from: 2, id: 'c0', to: 0, join: true }))
  assert.equal(order(s), 'c0/d0/-')
  assert.ok(change({ from: 0, id: 'c0', to: 1, join: true }))
  assert.ok(change({ insert: 0 }))
  assert.equal(order(s), '-/d0+c0/-')
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.ok(required(s.state.f).capsule && required(s.state.f).chuteDeployed)
  assert.equal(order(s), '')
  assert.equal(s.dispatch({ type: 'stage' }), false)
})

await test('boosters can leave Launch, stay cold on a running core and ignite after a reload', () => {
  const vehicle = design(defaults)
  const delayed = design(editStaging(vehicle, drag(preflight(vehicle), 0, 1, 'i3')))
  assert.equal(sequenceKey(preflight(delayed)), 'i2/i3/d2/d1+i1')
  const stack = build(delayed)
  assert.equal(stats(stack).thrust, stack[1].force)
  const s = fly(delayed)
  s.tick()
  assert.equal(order(s), 'i3/d2/d1+i1')
  const [booster, core] = required(s.state.f).stages
  assert.equal(booster.fuel, booster.full)
  assert.ok(core.fuel < core.full)
  const resumed = restore(s)
  assert.ok(resumed.dispatch({ type: 'stage' }))
  resumed.tick()
  assert.equal(order(resumed), 'd2/d1+i1')
  assert.ok(required(resumed.state.f).stages[0].fuel < booster.fuel)
  assert.ok(required(resumed.state.f).stages[1].fuel < core.fuel)
  const returned = editStaging(delayed, drag(preflight(delayed), 1, 0, 'i3', true))
  assert.equal(sequenceKey(preflight(returned)), 'i3+i2/d2/d1+i1')
  assert.equal(stats(build(returned)).thrust, stack[0].force + stack[1].force)
})

await test('Launch stays available as an empty target when moving the only engine', () => {
  const delayed = design(editStaging(core, drag(preflight(core), 0, 1, 'i1')))
  assert.equal(sequenceKey(preflight(delayed)), '-/i1')
  assert.equal(stats(build(delayed)).thrust, 0)
  const s = createSession()
  assert.equal(s.dispatch({ type: 'launch', value: { config: delayed, site: 2, auto: false } }), false)
  assert.equal(editStaging(delayed, { sequence: '-/i1', remove: 0 }), delayed)
  const ready = editStaging(delayed, drag(preflight(delayed), 1, 0, 'i1', true))
  assert.equal(sequenceKey(preflight(ready)), 'i1')
  assert.equal(order(fly(ready)), '')
})

await test('a delayed booster discarded before ignition never fires or stops the core', () => {
  const vehicle = design(defaults)
  const delayed = editStaging(vehicle, drag(preflight(vehicle), 0, 2, 'i3'))
  assert.ok(preflight(delayed)[2][0].skipped)
  const s = fly(delayed)
  assert.equal(order(s), 'd2/i3/d1+i1')
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.equal(order(s), 'd1+i1')
  assert.ok(required(s.state.f).stages[0].fuel < required(s.state.f).stages[0].full)
})

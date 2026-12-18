import { registry, vesselSnapshot } from '../src/fleet/registry.ts'
import { routeStep } from '../src/flight/routes.ts'
import { connect, matchingPipes, tankPorts } from '../src/vehicle/plumbing.ts'
import { coastPumps } from '../src/flight/pump.ts'
import { impact } from '../src/flight/impact.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSession } from '../src/flight/session.ts'
import { parseCheckpoint } from '../src/flight/checkpoint.ts'
import { stage, start, stats, step, system, spendDeltaV, G0, measure } from '../src/flight/sim.ts'
import { engines } from '../src/flight/propulsion.ts'
import { massProperties } from '../src/flight/rcs.ts'
import { design, emptyDesign, parts } from '../src/vehicle/parts.ts'
import { handoff } from '../src/campaign/handoff.ts'
import { anchors, exceedsReach, pumpSpan, withinReach } from '../src/vehicle/assembly.ts'
import { balance, advancePipes, pipeFlow, pipeSeconds } from '../src/flight/pipe-flow.ts'
import { insertStage, fit, mount } from './assembly-helpers.ts'

const motor = parts.engine[1]
const flow = motor.force / (G0 * motor.isp)
function craft(mode?: 'inward' | 'outward') {
  const core = fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[0]), motor)
  const tanks = mount(core, parts.tank[3], { host: 1, at: 0.5, angle: 0 }, 2)
  const made = fit(mount(tanks, motor, { host: 1, branch: 0 }), parts.separator[1])
  if (mode) {
    const linked = connect(made, made.nodes, mode === 'inward' ? 1 : 0, mode === 'inward' ? 0 : 1, true)
    assert.ok(linked)
    return linked
  }
  return made
}
function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected)
}

await test('Two 200 kg/s pumps change the remaining core fuel at equal burn time', () => {
  const duration = 24000 / (3 * flow)
  for (const mode of [undefined, 'inward', 'outward'] as const) {
    const f = start(system(), 2, design(craft(mode)), false)
    const initial = stats(f.stages)
    const [side, core] = f.stages
    for (let i = 0; i < Math.floor(duration * 60); i++) step(f, 1 / 60)
    step(f, duration - Math.floor(duration * 60) / 60)
    const moved = mode ? duration * (mode === 'inward' ? 400 : -400) : 0
    close(side.fuel, 8000 - moved)
    close(core.fuel, 28000 + moved)
    close(initial.mass - stats(f.stages).mass, 24000)
    close(massProperties(f).mass, stats(f.stages).mass)
    const before = stats(f.stages).mass
    stage(f)
    close(before - stats(f.stages).mass, side.dry + side.fuel)
    step(f, 1 / 60)
    close(core.fuel, 28000 + moved - flow / 60)
  }
})

await test('Coasting fills only available space, never reverses, and stops at an empty donor', () => {
  const f = start(system(), 2, craft('inward'), false)
  const [side, core] = f.stages
  f.throttle = 0
  f.y += 150000
  core.fuel -= 1
  balance(core)
  step(f, 1 / 60)
  close(core.fuel, core.full)
  close(side.fuel, side.full - 1)
  step(f, 1 / 60)
  close(side.fuel, side.full - 1)
  side.fuel = 1
  core.fuel -= 500
  balance(core)
  balance(side)
  step(f, 1 / 60)
  close(side.fuel, 0)
  close(core.fuel, core.full - 499)
  step(f, 1 / 60)
  close(side.fuel, 0)
})

await test('A dry receiver burns only delivered fuel and a dry source cuts the pump mid-tick', () => {
  const f = start(system(), 2, craft('inward'), false)
  f.y += 150000
  const [side, core] = f.stages
  core.fuel = 0
  balance(core)
  step(f, 1 / 60)
  close(f.thrust ?? 0, motor.force * (2 + 400 / flow))
  close(core.fuel, 0)
  side.fuel = (2 * flow + 400) / 120
  balance(side)
  step(f, 1 / 60)
  close(f.thrust ?? 0, (motor.force * (2 + 400 / flow)) / 2)
  close(side.fuel + core.fuel, 0)
  assert.deepEqual(engines(f.stages), [])
})

await test('Pump mass, separation and delayed ignition agree with the vacuum budget', () => {
  const bare = start(system(), 2, craft(), false)
  for (const pump of ['outward', 'inward'] as const) {
    for (const airStart of [true, false]) {
      const f = start(system(), 2, { ...craft(pump), airStart, fill: 50 }, false)
      const owner = pump === 'inward' ? 0 : 1
      close(f.stages[owner].dry - bare.stages[owner].dry, 50)
      const before = structuredClone(f.stages)
      const { dv } = stats(f.stages)
      assert.deepEqual(f.stages, before)
      assert.ok(spendDeltaV(f, dv * 0.9))
      close(stats(f.stages).dv, dv * 0.1)
    }
  }
})
await test('Pump direction and balances survive a mid-burn checkpoint', () => {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: craft('inward'), auto: false } }))
  s.tick()
  const checkpoint = parseCheckpoint(JSON.parse(JSON.stringify(s.snapshot())))
  assert.ok(checkpoint)
  const restored = createSession({ checkpoint })
  for (let i = 0; i < 60; i++) {
    s.tick()
    restored.tick()
  }
  assert.deepEqual(restored.snapshot(), s.snapshot())
  assert.equal(restored.state.f?.stages[0].tanks?.[0].outlets.length, 1)
})

await test('Throttling to 75 percent lets the two pumps keep the core full through separation', () => {
  const f = start(system(), 2, craft('inward'), false)
  f.throttle = 0.75
  const [side, core] = f.stages
  const seconds = pipeSeconds(f.stages, f.throttle)
  close(seconds, side.full / (3 * flow * f.throttle))
  for (let i = 0; i < Math.floor(seconds * 60); i++) step(f, 1 / 60)
  step(f, seconds - Math.floor(seconds * 60) / 60)
  close(side.fuel, 0)
  close(core.fuel, core.full)
  stage(f)
  step(f, 1 / 60)
  close(core.fuel, core.full - (flow * 0.75) / 60)
})

await test('Routing one copy changes only its balance. Mirroring creates a complete set in either direction.', () => {
  for (const count of [2, 4]) {
    const c = craft()
    c.nodes[1].sides[0].copies = count
    const one = connect(c, c.nodes, count, 0, false)
    assert.ok(one)
    const f = start(system(), 2, { ...one, fill: 50 }, false)
    f.throttle = 0
    f.y += 150000
    step(f, 0.25)
    const [outer, core] = f.stages
    assert.ok(outer.tanks)
    for (const [i, tank] of outer.tanks.entries()) close(tank.fuel, tank.full - (i === count - 1 ? 50 : 0))
    close(core.fuel, 18050)
    close(massProperties(f).mass, stats(f.stages).mass)
    assert.equal(connect(one, one.nodes, 0, count, true), undefined)
    for (const [a, b] of [
      [0, count],
      [count, 0],
    ]) {
      const all = connect(c, c.nodes, a, b, true)
      assert.ok(all)
      assert.equal(all.pipes.length, count)
      const live = start(system(), 2, design(all), false)
      step(live, 0.25)
      const tanks = live.stages[0].tanks
      assert.ok(tanks)
      for (const tank of tanks) close(tank.fuel, tanks[0].fuel)
      close(massProperties(live).mass, stats(live.stages).mass)
    }
  }
})

await test('Two copies on one ring require a single directed pipe, never a mirrored loop', () => {
  const c = craft()
  assert.equal(connect(c, c.nodes, 1, 2, true), undefined)
  assert.equal(connect(c, c.nodes, 1, 1, false), undefined)
  const linked = connect(c, c.nodes, 1, 2, false)
  assert.ok(linked)
  assert.equal(connect(linked, linked.nodes, 2, 1, false), undefined)
  const f = start(system(), 2, linked, false)
  const side = f.stages[0]
  step(f, 0.25)
  assert.ok(side.tanks)
  close(side.tanks[1].fuel - side.tanks[0].fuel, 100)
  const dv = stats(f.stages).dv
  assert.ok(spendDeltaV(f, 100))
  close(stats(f.stages).dv, dv - 100)
})

await test('An upper tank feeds the lower core until separation. Inserting another tank keeps the destination.', () => {
  const c = insertStage(craft(), parts.tank[10], parts.engine[11])
  const linked = connect(c, c.nodes, 0, 1, false)
  assert.ok(linked)
  const moved = mount(linked, parts.tank[2], { insert: 3 })
  const saved = design({ ...moved, fill: 50 })
  const f = start(system(), 2, saved, false)
  f.throttle = 0
  f.y += 150000
  const [, core, upper] = f.stages
  assert.ok(core.tanks)
  step(f, 0.25)
  close(core.tanks[0].fuel, core.tanks[0].full / 2)
  close(core.tanks[1].fuel, core.tanks[1].full / 2 + 50)
  close(upper.fuel, upper.full - 50)
  close(stats(f.stages).mass, massProperties(f).mass)
  stage(f)
  step(f, 0.25)
  close(upper.fuel, upper.full - 100)
  stage(f)
  step(f, 0.25)
  close(upper.fuel, upper.full - 100)
})

await test('A branched loop settles without cycling tiny amounts between empty tanks', () => {
  const core = fit(fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[0]), parts.tank[0]), motor)
  const tanks = mount(core, parts.tank[3], { host: 1, at: 0.5, angle: 0 }, 4)
  let c = fit(mount(tanks, motor, { host: 1, branch: 0 }), parts.separator[1])
  for (const [from, to] of [
    [4, 1],
    [3, 0],
    [1, 2],
    [5, 4],
    [1, 5],
    [2, 3],
    [3, 4],
    [3, 5],
  ]) {
    const linked = connect(c, c.nodes, from, to, false)
    assert.ok(linked)
    c = linked
  }
  const f = start(system(), 2, { ...c, fill: 50 }, false)
  f.throttle = 0
  f.y += 95000
  f.vx = measure(f).circular
  const copy = structuredClone(f.stages)
  // Fail quickly on stalled time before exercising the full flight loop.
  let elapsed = 0
  for (let n = 0; n < 100 && elapsed < 200; n++) {
    const rates = pipeFlow(copy, 0)
    const dt = Math.min(200 - elapsed, rates.limit)
    advancePipes(copy, rates, dt)
    elapsed += dt
  }
  close(elapsed, 200)
  const parked = structuredClone(f.stages)
  coastPumps(parked, 200)
  for (let i = 0; i < 12000; i++) step(f, 1 / 60)
  close(f.stages[0].fuel, 12000)
  close(f.stages[1].fuel, 72000)
  for (const [i, stage] of parked.entries()) {
    for (const [j, tank] of (stage.tanks ?? []).entries()) close(tank.fuel, f.stages[i].tanks?.[j].fuel ?? -1)
  }
})

await test('A full relay can take the share left unused by a dry donor', () => {
  let c = craft()
  c.nodes[1].sides[0].copies = 4
  for (const [from, to] of [
    [0, 2],
    [4, 0],
    [3, 4],
    [3, 1],
    [1, 0],
    [4, 1],
    [3, 0],
  ]) {
    const linked = connect(c, c.nodes, from, to, false)
    assert.ok(linked)
    c = linked
  }
  const f = start(system(), 2, { ...c, fill: 50 }, false)
  const first = pipeFlow(f.stages, 0)
  advancePipes(f.stages, first, 24)
  advancePipes(f.stages, pipeFlow(f.stages, 0), 6)
  close(f.stages[0].tanks?.[0].fuel ?? 0, 12000)
})

await test('Campaign handoff scales individual fuel balances before the next tick', () => {
  const base = insertStage(craft(), parts.tank[10], parts.engine[11])
  const linked = connect(base, base.nodes, 0, 1, false)
  assert.ok(linked)
  const checkpoint = handoff(0, { score: 50 }, linked)
  assert.ok(parseCheckpoint(checkpoint))
  const session = createSession({ checkpoint })
  const f = session.state.f
  assert.ok(f)
  const fuel = f.stages[0].fuel
  close(fuel, 8640)
  assert.ok(Number.isFinite(stats(f.stages).dv))
  f.docked = false
  step(f, 1 / 60)
  close(f.stages[0].fuel, fuel)
  checkpoint.flight.stages[0].fuel -= 1
  assert.equal(parseCheckpoint(checkpoint), undefined)
})

await test('A full relay feeds firing side engines consistently in the budget and in flight', () => {
  const base = insertStage(craft(), parts.tank[10], parts.engine[11])
  base.nodes[3].sides[0].copies = 4
  const first = connect(base, base.nodes, 0, 1, false)
  assert.ok(first)
  const linked = connect(first, first.nodes, 1, 2, true)
  assert.ok(linked)
  const f = start(system(), 2, { ...linked, airStart: true }, false)
  f.y += 150000
  f.throttle = 1
  const before = stats(f.stages)
  const duration = pipeSeconds(f.stages, 1)
  step(f, 1 / 60)
  close(before.dv - stats(f.stages).dv, motor.isp * G0 * Math.log(before.mass / stats(f.stages).mass))
  for (let i = 1; i < Math.floor(duration * 60); i++) step(f, 1 / 60)
  assert.ok(f.stages[0].fuel > 0)
  step(f, 1 / 60)
  close(f.stages[0].fuel, 0)
})

await test('Mirrored routes persist through a checkpoint and consume the predicted propellant', () => {
  const c = craft()
  const linked = connect(c, c.nodes, 1, 0, true)
  assert.ok(linked)
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: linked, auto: false } }))
  for (let i = 0; i < 30; i++) s.tick()
  const checkpoint = parseCheckpoint(JSON.parse(JSON.stringify(s.snapshot())))
  assert.ok(checkpoint)
  const restored = createSession({ checkpoint })
  for (let i = 0; i < 100; i++) {
    s.tick()
    restored.tick()
  }
  assert.deepEqual(s.snapshot(), restored.snapshot())
  const f = restored.state.f
  assert.ok(f)
  const original = structuredClone(f.stages)
  const dv = stats(f.stages).dv
  assert.deepEqual(f.stages, original)
  assert.ok(spendDeltaV(f, dv * 0.9))
  close(stats(f.stages).dv, dv * 0.1)
})

await test('Parked orbits and departure waits transfer exactly as much as a piloted coast', () => {
  const config = craft('inward')
  const session = createSession()
  const f = start(session.state.bodies, 2, { ...config, fill: 50 }, false)
  session.state.f = f
  f.throttle = 0
  f.y += 95000
  f.vx = measure(f).circular
  const world = registry({ length: 0, getItem: () => null, setItem: () => {}, key: () => null })
  world.begin('Pump trial', session)
  world.park(session)
  const entry = world.entries[0]
  assert.equal(entry.mode, 'coast')
  const seed = structuredClone(entry.checkpoint)
  const marker = world.objects(session.state.bodies)[0]
  const late = marker.at(10)
  const early = marker.at(2)
  close(early.stages[1].fuel, 18800)
  close(late.stages[1].fuel, 22000)
  const snapshot = vesselSnapshot(entry, entry.savedAt + 10)
  const window = createSession({ checkpoint: entry.checkpoint }).state.f
  assert.ok(window)
  window.transfer = { leg: 'Window', target: window.bodies[4], route: true, depart: window.t + 20, eta: 20 }
  routeStep(window, 10)
  for (let i = 0; i < 600; i++) step(f, 1 / 60)
  for (const [i, stage] of f.stages.entries()) {
    close(snapshot.flight.stages[i].fuel, stage.fuel)
    close(window.stages[i].fuel, stage.fuel)
  }
  const later = vesselSnapshot(entry, entry.savedAt + 1e7)
  close(later.flight.stages[1].fuel, 36000)
  close(later.flight.stages[0].fuel, 6000)
  assert.deepEqual(entry.checkpoint, seed)
})

await test('A coast through a full intermediate tank is independent of the orbital time step', () => {
  const base = craft()
  const first = connect(base, base.nodes, 1, 2, false)
  assert.ok(first)
  const linked = connect(first, first.nodes, 2, 0, false)
  assert.ok(linked)
  const f = start(system(), 2, { ...linked, fill: 50 }, false)
  const background = structuredClone(f.stages)
  f.throttle = 0
  f.y += 150000
  coastPumps(background, 5)
  for (let i = 0; i < 300; i++) step(f, 1 / 60)
  for (const [i, s] of background.entries()) close(s.fuel, f.stages[i].fuel)
  close(background[1].fuel, 19000)
  close(background[0].tanks?.[1].fuel ?? 0, 12000)
})

await test('A dry loop with a branch cannot stall an independent pump on the same craft', () => {
  const stage = start(system(), 2, craft(), false).stages[1]
  stage.tanks = [[1, 3], [2], [0], [], [5], []].map((outlets, id) => ({
    id,
    outlets,
    full: 6000,
    fuel: id === 4 ? 6000 : 0,
  }))
  stage.fuel = 6000
  coastPumps([stage], 2)
  assert.deepEqual(
    stage.tanks.map((t) => t.fuel),
    [0, 0, 0, 0, 5600, 400],
  )
  close(stage.fuel, 6000)
})

await test('Exchanging fuel after a parked coast fills the current tanks and refreshes existing markers', () => {
  const world = registry({ length: 0, getItem: () => null, setItem: () => {}, key: () => null })
  const receiver = createSession()
  const f = start(receiver.state.bodies, 2, { ...craft('inward'), fill: 50 }, false)
  receiver.state.f = f
  f.throttle = 0
  f.y += 95000
  f.vx = measure(f).circular
  world.begin('Receiver', receiver)
  world.park(receiver)
  const donor = createSession()
  donor.state.f = start(donor.state.bodies, 2, craft(), false)
  donor.state.f.throttle = 0
  donor.state.f.orbit = true
  world.begin('Donor', donor)
  const [marker] = world.objects(donor.state.bodies)
  const position = marker.at(10)
  Object.assign(donor.state.f, { x: position.x, y: position.y, vx: position.vx, vy: position.vy, t: 10 })
  assert.equal(world.transfer(donor, marker.id, true, 3000), 3000)
  const after = marker.at(10)
  close(after.stages[0].fuel, 23000)
  close(after.stages[1].fuel, 22000)
  close(marker.at(11).stages[1].fuel, 22400)
})

await test('Full and dry radial cycles leave separate pumps running', () => {
  for (const dry of [false, true]) {
    let c = craft()
    c.nodes[1].sides[0].copies = 4
    const links = dry
      ? [
          [0, 1],
          [3, 1],
          [3, 2],
          [2, 4],
          [4, 3],
        ]
      : [
          [2, 0],
          [0, 3],
          [3, 1],
          [1, 4],
          [4, 3],
        ]
    for (const [from, to] of links) {
      const next = connect(c, c.nodes, from, to, false)
      assert.ok(next)
      c = next
    }
    const f = start(system(), 2, { ...c, fill: 50 }, false)
    if (dry) {
      f.stages[0].fuel = 0
      for (const t of f.stages[0].tanks ?? []) t.fuel = 0
    }
    coastPumps(f.stages, 30)
    close(f.stages[1].fuel, dry ? 12000 : 24000)
  }
})

await test('A long coast preserves the steady distribution in a circulating network', () => {
  let c = craft()
  c.nodes[1].sides[0].copies = 4
  for (const [from, to] of [
    [0, 1],
    [2, 0],
    [0, 3],
    [1, 2],
    [3, 1],
    [4, 1],
    [4, 2],
  ]) {
    const next = connect(c, c.nodes, from, to, false)
    assert.ok(next)
    c = next
  }
  const f = start(system(), 2, { ...c, fill: 50 }, false)
  const parked = structuredClone(f.stages)
  coastPumps(parked, 1e7)
  f.throttle = 0
  f.y += 95000
  f.vx = measure(f).circular
  for (let i = 0; i < 12000; i++) step(f, 1 / 60)
  // Three full radial tanks circulate fuel. The fourth has no inlet.
  close(parked[0].fuel, 36000)
  close(parked[1].fuel, 30000)
  for (const [i, stage] of parked.entries()) close(stage.fuel, f.stages[i].fuel)
})

await test('Adjacent four-way connections repeat in opposite pairs and reject a mirrored return pipe', () => {
  const c = craft()
  c.nodes[1].sides[0].copies = 4
  const linked = connect(c, c.nodes, 4, 1, true)
  assert.ok(linked)
  const ports = tankPorts(linked.nodes)
  assert.deepEqual(linked.pipes, [
    { from: ports[4].id, to: ports[1].id },
    { from: ports[2].id, to: ports[3].id },
  ])
  assert.deepEqual(matchingPipes(ports, linked.pipes, 1), linked.pipes)
  assert.equal(connect(c, c.nodes, 2, 4, true), undefined)
  assert.ok(connect(c, c.nodes, 2, 4, false))
})

await test('Pump reach uses 3D centers and protects the entire mirrored edit and existing lines', () => {
  const c = insertStage(fit(craft(), parts.tank[9]), parts.tank[10], parts.engine[11])
  const core = fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[1]), motor)
  const pair = mount(mount(core, parts.tank[8], { insert: 1 }), parts.tank[5], { insert: 1 })
  const exact = connect(pair, pair.nodes, 0, 1, false)
  assert.ok(exact)
  const length = pumpSpan(anchors(pair), [{ from: 0, to: 1 }])
  close(length, 6)
  assert.ok(withinReach(length))
  assert.equal(exceedsReach(pair, exact), false)
  assert.equal(withinReach(6.025), false)
  const near = connect(c, c.nodes, 0, 1, false)
  const far = connect(c, c.nodes, 0, 2, true)
  assert.ok(near && far)
  assert.equal(exceedsReach(c, near), false)
  assert.equal(far.pipes.length, 2)
  assert.equal(exceedsReach(c, far), true)
  assert.equal(exceedsReach(near, mount(near, parts.tank[2], { insert: 3 })), true)
  assert.equal(exceedsReach(far, design(far)), false)
})

await test('A pump survives loss of its receiver, but leaves with its source', () => {
  for (const mode of ['inward', 'outward'] as const) {
    const session = createSession()
    const f = start(session.state.bodies, 2, craft(mode), false)
    session.state.f = f
    const blueprint = structuredClone(f.config)
    const before = stats(f.stages).mass
    const side = f.stages[0]
    stage(f)
    const staged = stats(f.stages).mass
    close(staged, before - side.fuel - side.dry)
    const outlets = mode === 'outward' ? 2 : 0
    assert.equal(f.stages[0].tanks?.[0].outlets.length, outlets)
    f.gear = false
    f.pitch = 0
    assert.ok(impact(f, 7.1, 7.1))
    close(stats(f.stages).mass, staged - motor.dry)
    close(massProperties(f).mass, staged - motor.dry)
    assert.equal(f.stages[0].tanks?.[0].outlets.length, outlets)
    assert.deepEqual(f.config, blueprint)
    const checkpoint = parseCheckpoint(session.snapshot())
    assert.ok(checkpoint)
    const restored = createSession({ checkpoint }).state.f
    assert.ok(restored)
    const fuel = restored.stages[0].fuel
    coastPumps(restored.stages, 1000)
    close(restored.stages[0].fuel, fuel)
    close(massProperties(restored).mass, staged - motor.dry)
  }
})

await test('A broken upper stage keeps its own remaining fuel after losing the lower stack', () => {
  for (const mode of [undefined, 'inward', 'outward'] as const) {
    const c = craft(mode)
    c.nodes.splice(
      1,
      0,
      { slot: 'tank', index: 0, sides: [] },
      { slot: 'engine', index: motor.index, separator: 0, sides: [] },
    )
    const f = start(system(), 2, { ...c, fill: 50 }, false)
    const upper = f.stages[2]
    upper.fuel = 27123
    balance(upper)
    f.pitch = 0
    f.gear = false
    assert.ok(impact(f, 10.5, 10.5))
    assert.equal(f.stages.length, 1)
    assert.equal(f.stages[0].force, 0)
    close(f.stages[0].fuel, 27123)
    if (mode) assert.equal(f.stages[0].tanks?.[0].fuel, 27123)
  }
})

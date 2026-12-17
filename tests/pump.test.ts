import { connect, matchingPipes, tankPorts } from '../src/vehicle/plumbing.ts'
import { secondsToSideEmpty } from '../src/flight/pump.ts'
import type { PumpDirection } from '../src/vehicle/assembly.ts'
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
import { advancePipes, pipeFlow, pipeSeconds } from '../src/flight/pipe-flow.ts'
import { fit, mount } from './assembly-helpers.ts'

const motor = parts.engine[1]
const flow = motor.force / (G0 * motor.isp)
function craft(mode?: PumpDirection) {
  const core = fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[0]), motor)
  const tanks = mount(core, parts.tank[3], { host: 1, at: 0.5, angle: 0 }, 2)
  const made = fit(mount(tanks, motor, { host: 1, branch: 0 }), parts.separator[1])
  if (mode) made.nodes[1].sides[0].pump = mode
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
  step(f, 1 / 60)
  close(core.fuel, core.full)
  close(side.fuel, side.full - 1)
  step(f, 1 / 60)
  close(side.fuel, side.full - 1)
  side.fuel = 1
  core.fuel -= 500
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
  step(f, 1 / 60)
  close(f.thrust ?? 0, motor.force * (2 + 400 / flow))
  close(core.fuel, 0)
  side.fuel = (2 * flow + 400) / 120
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
      close(f.stages[0].dry - bare.stages[0].dry, 50)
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
  assert.equal(restored.state.f?.stages[0].pump, 'inward')
})

await test('Throttling to 75 percent lets the two pumps keep the core full through separation', () => {
  const f = start(system(), 2, craft('inward'), false)
  f.throttle = 0.75
  const [side, core] = f.stages
  const seconds = secondsToSideEmpty(f.stages, f.throttle)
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
  const c = fit(craft(), parts.upper[0])
  const linked = connect(c, c.nodes, 0, 1, false)
  assert.ok(linked)
  const moved = mount(linked, parts.tank[2], { insert: 2 })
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
  for (let i = 0; i < 12000; i++) step(f, 1 / 60)
  close(f.stages[0].fuel, 12000)
  close(f.stages[1].fuel, 72000)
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
  const base = fit(craft(), parts.upper[0])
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
  const base = fit(craft(), parts.upper[0])
  base.nodes[2].sides[0].copies = 4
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
  const c = fit(craft(), parts.upper[0])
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
  assert.equal(exceedsReach(near, mount(near, parts.tank[2], { insert: 2 })), true)
  assert.equal(exceedsReach(far, design(far)), false)
})

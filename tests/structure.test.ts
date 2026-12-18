import { flyAscent } from './harness/manual-ascent.ts'
import { handoff } from '../src/campaign/handoff.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createSession, type FlightEvent } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { start, step, system, stage } from '../src/flight/sim.ts'
import { impact } from '../src/flight/impact.ts'
import { massProperties } from '../src/flight/rcs.ts'
import {
  heatFin,
  advanceFin,
  advanceStructure,
  structure,
  compileStructure,
  type FinState,
} from '../src/flight/structure.ts'
import { design } from '../src/vehicle/parts.ts'
import { compose, spine, compile } from '../src/vehicle/assembly.ts'
import { rig, lastFrame, type cases } from './harness/rig.ts'
import { required } from '../src/required.ts'

const dt = 1 / 60
function run(name: keyof typeof cases, ticks = 95) {
  const trial = rig(name)
  for (let i = 0; i < ticks; i++) trial.tick()
  return trial
}
const near = (a: number, b: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

await test('off-axis flow breaks the exposed root and the alternate feed isolates the motor', () => {
  const straight = run('coast')
  const single = run('load')
  const mirror = run('mirror')
  const backed = run('backup')
  assert.equal(straight.f.finLosses, undefined)
  assert.equal(single.sample().volts, 0)
  assert.equal(single.sample().thrust, 0)
  assert.ok(backed.sample().thrust > 400000 && mirror.sample().volts === 28)
  assert.ok(single.sample().used < backed.sample().used)
  assert.ok(single.f.vx < backed.f.vx)
  const event = required(single.f.finLosses?.[0])
  assert.equal(event.id, '3-0-0')
  assert.equal(mirror.f.finLosses?.[0].id, '3-0-1')
  assert.equal(backed.f.finLosses?.[0].time, event.time)
  assert.equal(single.f.finLosses?.length, 1)
  near(structure(single.f).fins[0].x, -structure(mirror.f).fins[0].x)
  assert.ok(backed.f.rate * mirror.f.rate < 0)
  assert.deepEqual(single.f.config, design({ boost: 0 }))
  assert.equal(structure(single.f).fins.length, 1)
  assert.deepEqual(structure(single.f), compileStructure(required(single.f.hull), 2))
  assert.equal(single.f.stages[0].dry, compile(required(single.f.hull))[0].dry)
  assert.equal(single.f.stages[0].lift, compile(required(single.f.hull))[0].lift)
  assert.equal(structure(rig('load').f).fins.length, 2)
})

await test('temperature, exposure duration, stiffness, fuel and bus power can vary independently', () => {
  function sample(flux: number, steps: number, stiffness = 1) {
    const s: FinState = { temperature: 285, damage: 0, rate: 0, bend: 0 }
    for (let i = 0; i < steps; i++) advanceFin(s, 0.5, 110000, 300000 * flux, 300, dt, stiffness)
    return s
  }
  const cold = sample(0, 120),
    short = sample(1, 8),
    hot = sample(1, 120),
    stiff = sample(1, 120, 2)
  assert.equal(cold.damage, 0)
  assert.equal(short.damage, 0)
  assert.equal(hot.damage, 1)
  assert.ok(stiff.bend < hot.bend && stiff.temperature > hot.temperature)
  const temp = hot.temperature
  advanceFin(hot, 0, 0, 0, 300, dt)
  assert.ok(hot.temperature < temp)
  const dry = rig('load')
  dry.f.stages[0].fuel = 0
  dry.tick()
  assert.equal(dry.f.thrust, 0)
  const empty = rig('load', design({ boost: 0 }), 0)
  empty.tick()
  assert.equal(empty.sample().used, 0)
})

await test('a spinning vehicle splits without an impulse or a change in angular momentum', () => {
  const f = start(system(), 2, design({ boost: 0 }), false)
  f.rate = 0.6
  f.vx = 125
  f.vy = -50
  const before = massProperties(f)
  const x = f.x,
    y = f.y,
    vx = f.vx,
    vy = f.vy
  const states = required(f.finState)
  states['3-0-0'].temperature = 850
  states['3-0-0'].damage = 0.999
  f.q = 130000
  advanceStructure(f, 0.5, dt)
  const after = massProperties(f)
  const fragment = required(f.finLosses?.[0])
  near(after.mass + fragment.mass, before.mass)
  near(f.vx * after.mass + fragment.vx * fragment.mass, vx * before.mass)
  near(f.vy * after.mass + fragment.vy * fragment.mass, vy * before.mass)
  function angular(body: typeof fragment | typeof f) {
    return (body.y - y) * (body.vx - vx) - (body.x - x) * (body.vy - vy)
  }
  near(
    f.rate * before.pitch,
    f.rate * after.pitch + angular(f) * after.mass + angular(fragment) * fragment.mass,
    1e-4,
  )
})

await test('multiple failures commit once, preserve the remaining IDs and never revive spent hardware', () => {
  const c = design()
  const nodes = spine(c)
  const mount = required(nodes[3].sides.find((m) => m.slot === 'fins'))
  mount.copies = 4
  const f = start(system(), 2, compose(c, nodes), false)
  const original = structure(f)
  const states = required(f.finState)
  const keys = Object.keys(states)
  states[keys[2]].temperature = 425
  const twin = start(f.bodies, 2, f.config, false)
  assert.notEqual(twin.finState?.[keys[2]], states[keys[2]])
  stage(f)
  assert.notEqual(structure(f), original)
  assert.equal(f.finState?.[keys[2]], states[keys[2]])
  for (const i of [0, 1]) Object.assign(states[keys[i]], { damage: 0.999, temperature: 800 })
  f.q = 120000
  const fuel = f.stages[0].fuel
  advanceStructure(f, 0, dt)
  assert.deepEqual(
    f.finLosses?.map((e) => e.id),
    keys.slice(0, 2),
  )
  assert.deepEqual(Object.keys(required(f.finState)), keys.slice(2))
  assert.equal(f.stages[0].fuel, fuel)
  assert.equal(f.hull?.boost, 0)
  const model = structure(f)
  advanceStructure(f, 0, dt)
  assert.equal(structure(f), model)
  assert.equal(f.finLosses?.length, 2)
  stage(f)
  assert.equal(f.finState, undefined)
  assert.equal(structure(f).fins.length, 0)
})

await test('checkpoints around failure replay the same events and reject corrupted state', () => {
  const s = createSession()
  const probe = rig('load')
  let ticks = 0
  while (!probe.f.finLosses?.length && ticks < lastFrame) {
    probe.tick()
    ticks++
  }
  assert.ok(probe.f.finLosses?.length)
  const trial = run('load', ticks - 1)
  // Match the rig input for the failure tick before handing control to the session.
  trial.pump()
  s.state.f = trial.f
  const before = s.snapshot()
  const prediction = structuredClone(trial.f)
  for (let i = 0; i < 10; i++) step(prediction, dt)
  assert.deepEqual(s.snapshot(), before)
  assert.ok(isCheckpoint(before))
  function replay(reads: number) {
    const copy = createSession({ checkpoint: before })
    const events: FlightEvent[] = []
    copy.subscribe((event) => events.push(event))
    for (let i = 0; i < 10; i++) {
      copy.tick()
      for (let k = 0; k < reads; k++) structure(required(copy.state.f))
    }
    return { events, after: copy.snapshot() }
  }
  const result = replay(0)
  assert.deepEqual(result, replay(3))
  assert.equal(result.events.filter((e) => e.type === 'finLost').length, 1)
  const saved: unknown = JSON.parse(JSON.stringify(result.after))
  assert.ok(isCheckpoint(saved))
  const restored = createSession({ checkpoint: saved })
  assert.deepEqual(restored.snapshot(), result.after)
  const bad = required(saved.flight)
  const live = required(bad.finState)
  live['99-0-0'] = live['3-0-1']
  assert.ok(!isCheckpoint(saved))
  delete live['99-0-0']
  live['3-0-1'].temperature = NaN
  assert.ok(!isCheckpoint(saved))
  live['3-0-1'].temperature = 300
  bad.stages[0].fuel = bad.stages[0].full + 1
  assert.ok(!isCheckpoint(saved))
  const old = required(before.flight)
  delete old.finState
  assert.ok(isCheckpoint(before))
  const legacy = required(createSession({ checkpoint: before }).state.f)
  assert.equal(legacy.finState?.['3-0-0'].temperature, legacy.temperature)
  legacy.pitch = 0
  assert.ok(impact(legacy, 15, -15))
  assert.equal(legacy.finState, undefined)
})

await test('training and old damaged hulls save only the surviving mounts', () => {
  const c = design()
  const training = handoff(2, { score: 90, touchdown: { x: 2, vx: 0, vy: -1, remaining: 0.9, time: 12 } }, c)
  assert.ok(isCheckpoint(training))
  assert.equal(training.flight.finState, undefined)
  const s = createSession()
  const f = start(s.state.bodies, 2, c, false)
  s.state.f = f
  stage(f)
  const nodes = spine(c)
  nodes[3].sides = nodes[3].sides.filter((m) => m.slot !== 'boost')
  f.hull = compose(c, nodes)
  delete f.finState
  const old = s.snapshot()
  assert.ok(isCheckpoint(old))
  const restored = createSession({ checkpoint: old }).snapshot()
  assert.ok(isCheckpoint(restored))
  assert.deepEqual(Object.keys(required(restored.flight?.finState)), ['3-1-0', '3-1-1'])
  const ids = required(restored.flight?.hull?.nodes?.[3].sides[0].ids)
  ids[1] = ids[0]
  assert.ok(!isCheckpoint(restored))
})

await test('manual staging precedes a root failure within a warped tick', () => {
  const s = createSession()
  const f = rig('load', design()).f
  s.state.f = f
  s.state.warp = 4
  f.stages[0].fuel = 0
  const [id, other] = Object.keys(required(f.finState))
  Object.assign(required(f.finState)[id], { temperature: 800, damage: 0.999 })
  const events: FlightEvent[] = []
  s.subscribe((e) => events.push(e))
  assert.ok(s.dispatch({ type: 'stage' }))
  s.tick()
  assert.deepEqual(
    events.filter((e) => ['staged', 'finLost'].includes(e.type)).map((e) => e.type),
    ['staged', 'finLost'],
  )
  assert.deepEqual(Object.keys(required(f.finState)), [other])
  assert.equal(f.finLosses?.length, 1)
  near(required(f.finLosses)[0].time, dt)
  near(f.t, 4 * dt)
  assert.ok(isCheckpoint(s.snapshot()))
})

await test('legacy checkpoints reject invalid fin geometry before restore', () => {
  const s = createSession()
  s.state.f = rig('load').f
  const saved = s.snapshot()
  const flight = required(saved.flight)
  delete flight.finState
  flight.config.fins = 999
  assert.ok(!isCheckpoint(saved))
})

await test('a crosswind heats opposite fins when sideslip reverses', () => {
  function temperatures(vz: number) {
    const c = design({ boost: 0 })
    const nodes = spine(c)
    const fins = required(nodes[3].sides.find((m) => m.slot === 'fins'))
    assert.ok(fins.slot === 'fins')
    fins.angle = 0
    const f = start(system(), 2, compose(c, nodes), false)
    f.y += 16500
    f.vy = 900
    f.vz = vz
    f.pitch = 0
    f.throttle = 0
    step(f, dt)
    return Object.values(required(f.finState)).map((s) => s.temperature)
  }
  const [a, b] = temperatures(800)
  const [c, d] = temperatures(-800)
  // At the launch meridian, +Z velocity faces the fin mounted at angle zero.
  assert.ok(a > b)
  near(a, d)
  near(b, c)
})

await test('long coasts approach thermal equilibrium without oscillation', () => {
  const fin = { temperature: 285, bend: 0, rate: 0, damage: 0 }
  const fine = { ...fin }
  for (let i = 0; i < 12; i++) {
    const previous = fin.temperature
    heatFin(fin, 0, 240, 120)
    for (let j = 0; j < 120; j++) heatFin(fine, 0, 240, 1)
    assert.ok(fin.temperature >= 240 && fin.temperature <= previous)
    near(fin.temperature, fine.temperature, 0.1)
  }
})

await test('the stock ascent retains both fins through the gravity turn', () => {
  const session = createSession()
  const f = start(session.state.bodies, 2, design())
  session.state.f = f
  flyAscent(session)
  assert.ok(!f.end)
  assert.equal(f.finLosses, undefined)
  assert.equal(structure(f).fins.length, 2)
})

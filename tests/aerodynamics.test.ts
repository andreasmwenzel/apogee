import assert from 'node:assert/strict'
import test from 'node:test'
import { aerodynamicLoads } from '../src/flight/aerodynamics.ts'
import { massProperties } from '../src/flight/rcs.ts'
import { wind } from '../src/flight/rotation.ts'
import { stage, start, step, system, type Flight } from '../src/flight/sim.ts'
import { advanceStructure, structure } from '../src/flight/structure.ts'
import { required } from '../src/required.ts'
import { compose, spine } from '../src/vehicle/assembly.ts'
import { design } from '../src/vehicle/parts.ts'
import { rig } from './harness/rig.ts'

function craft(at = 0, angle = 0) {
  const config = design({ boost: 0 })
  const nodes = spine(config)
  const mount = required(nodes[3].sides.find((m) => m.slot === 'fins'))
  assert.ok(mount.slot === 'fins')
  mount.at = at
  mount.angle = angle
  const f = start(system(), 2, compose(config, nodes))
  f.y += 10000
  f.vx = wind(f).x
  f.vy = 500
  f.throttle = 0
  f.wheels = false
  return f
}

function sample(f: Flight, pitch = 0, lateral = 0) {
  const axial = Math.sqrt(1 - pitch ** 2 - lateral ** 2)
  return required(aerodynamicLoads(f, massProperties(f), 25000, 300, pitch, lateral, axial, 0))
}

function near(a: number, b: number, tolerance = 1e-8) {
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
}

await test('moving the same fins across the center of mass reverses the initial pitch response', () => {
  const aft = craft(),
    forward = craft(1)
  for (const f of [aft, forward]) {
    f.pitch = 0.1
    step(f, 1 / 60)
  }
  assert.ok(aft.rate < 0 && forward.rate > 0)
  near(aft.drag, forward.drag)
})

await test('fuel shifts the center of mass across a fixed mount without rebuilding geometry', () => {
  const f = craft(0.75)
  const initial = structure(f)
  const loaded = sample(f, 0.1)
  f.stages[0].fuel *= 0.5
  const lighter = sample(f, 0.1)
  assert.equal(structure(f), initial)
  assert.ok(loaded.pitch < 0 && lighter.pitch > 0)
  near(loaded.x, lighter.x)
  near(loaded.y, lighter.y)
})

await test('lift is perpendicular to airflow and bank rotates the sensitive axis', () => {
  const f = craft()
  const pitch = sample(f, 0.1)
  const yaw = sample(craft(0, Math.PI / 2), 0, 0.1)
  near(yaw.yaw, -pitch.pitch)
  near(yaw.z, pitch.x)
  near(yaw.pitch, 0)
  near(pitch.yaw, 0)
  near(pitch.x * 0.1 + pitch.y * Math.sqrt(0.99), -pitch.drag)
  f.bank = Math.PI / 2
  const banked = sample(f, 0, -0.1)
  near(banked.pitch, pitch.pitch)
  near(banked.yaw, 0)
  const cross = sample(f, 0.1)
  assert.ok(Math.abs(cross.pitch) < pitch.pitch * 0.5)
})

await test('rotation changes root incidence, damps body rates and has zero aerodynamic effect in vacuum', () => {
  const f = craft()
  f.rate = 0.5
  const loads = sample(f)
  assert.ok(loads.pitch < 0)
  const edge = craft(0, Math.PI / 2)
  edge.rate = 0.5
  const sides = required(sample(edge).flow).sides
  assert.ok(sides[0] < 0 && sides[1] > 0)
  const yaw = craft(0, Math.PI / 2)
  yaw.yawRate = 0.5
  assert.ok(sample(yaw).yaw < 0)
  const before = f.rate
  f.y = f.b.R + 100000
  step(f, 1 / 60)
  assert.equal(f.q, 0)
  assert.equal(f.drag, 0)
  assert.equal(f.rate, before)
})

await test('bend changes the next load and a missing fin leaves one offset drag force', () => {
  const f = craft()
  const initial = sample(f)
  const root = required(f.finState)[structure(f).fins[0].id]
  root.bend = 0.1
  near(sample(f).pitch, 0)
  assert.ok(sample(f, 0.1).pitch < sample(craft(), 0.1).pitch)
  Object.assign(root, { temperature: 850, damage: 0.999 })
  f.q = 150000
  advanceStructure(f, 0, 1 / 60)
  assert.equal(structure(f).fins.length, 1)
  required(f.finState)[structure(f).fins[0].id].bend = 0.1
  const after = sample(f)
  const drag = initial.drag - after.drag
  assert.ok(drag > 0)
  near(after.pitch, 0)
  near(after.yaw, -(structure(f).fins[0].z - massProperties(f).z) * drag)
  near(after.y, -after.drag)
})

await test('free atmospheric pitch converges under timestep refinement', () => {
  function trial(hz: number) {
    const f = craft()
    f.pitch = 0.1
    for (let i = 0; i < 2 * hz; i++) step(f, 1 / hz)
    // The restoring moment carries the nose just past the velocity vector.
    assert.ok(!f.end && !f.finLosses && f.pitch > -0.03 && f.pitch < 0)
    return f.pitch
  }
  const normal = trial(60),
    fine = trial(120),
    finer = trial(240)
  assert.ok(Math.abs(fine - finer) < Math.abs(normal - fine))
  near(normal, finer, 0.001)
})

await test('after a hot root fails, the coasting trajectory agrees under timestep refinement', () => {
  const runs = [60, 120, 240].map((hz) => {
    const { f } = rig('load')
    f.throttle = 0
    for (let i = 0; i < hz * 4; i++) step(f, 1 / hz)
    assert.ok(!f.end)
    const losses = required(f.finLosses)
    assert.deepEqual(
      losses.map((loss) => loss.id),
      ['3-0-0'],
    )
    return { time: losses[0].time, pitch: f.pitch }
  })
  for (const run of runs.slice(1)) {
    near(run.time, runs[0].time, 1 / 60 + 1e-10)
    near(run.pitch, runs[0].pitch, 0.005)
  }
})

await test('fin faces damp roll and use the catalogue area on both sides of the flow', () => {
  const f = craft()
  const edge = craft(0, Math.PI / 2)
  for (const flow of [-0.1, 0.1]) {
    const face = sample(f, flow)
    const aligned = sample(edge, flow)
    // A swept pair contributes five square metres. Body forces and drag
    // are identical in the comparison, leaving only projected fin lift.
    near(face.x - aligned.x, -25000 * 5 * 2 * flow * (1 - flow ** 2))
    assert.ok(Math.abs(aligned.pitch) < Math.abs(face.pitch) * 0.05)
  }
  f.rollRate = 0.5
  const positive = sample(f)
  f.rollRate = -0.5
  const negative = sample(f)
  assert.ok(positive.roll < 0)
  near(negative.roll, -positive.roll)
  near(positive.x, 0)
})

await test('exposed upper fins act before staging and remain after the core drops', () => {
  const config = design({ boost: 0 })
  const nodes = spine(config)
  const fins = required(nodes[3].sides.find((m) => m.slot === 'fins'))
  assert.ok(fins.slot === 'fins')
  fins.angle = 0
  nodes[3].sides = []
  nodes[1].sides.push(fins)
  const f = start(system(), 2, compose(config, nodes))
  assert.ok(sample(f, 0.1).pitch < 0)
  const before = structure(f).fins.map((fin) => fin.id)
  stage(f)
  assert.deepEqual(
    structure(f).fins.map((fin) => fin.id),
    before,
  )
  assert.notEqual(sample(f, 0.1).pitch, 0)
})

await test('broadside loads bend both roots equally while windward exposure heats one edge', () => {
  function load(angle: number) {
    const f = craft(0, angle)
    const aero = sample(f, 0.5)
    f.q = 25000
    f.heatFlux = 100000
    advanceStructure(f, 0.5, 1 / 60, 0, aero.flow, 0)
    return Object.values(required(f.finState))
  }
  const [a, b] = load(0)
  const [hot, cool] = load(Math.PI / 2)
  near(a.bend, b.bend)
  near(a.temperature, b.temperature)
  near(hot.bend, cool.bend)
  assert.ok(a.bend > hot.bend)
  assert.ok(hot.temperature > a.temperature && cool.temperature < a.temperature)
})

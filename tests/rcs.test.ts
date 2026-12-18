import { required } from '../src/required.ts'
import type { Design } from '../src/vehicle/parts.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, parts, design, install } from '../src/vehicle/parts.ts'
import { place, quickPoint } from '../src/vehicle/assembly.ts'
import { G0, stats, start, step, stage, system, measure } from '../src/flight/sim.ts'
import { createSession } from '../src/flight/session.ts'
import { efficiency, performanceAt } from '../src/flight/propulsion.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { fireRcs, massProperties, rcsSupply, inertialForce, rotateBody } from '../src/flight/rcs.ts'

const [puff, surge] = parts.utility.filter((p) => p.shape === 'rcs')
const near = (a: number, b: number, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b)
const mount = (p = puff, k = 2, host = 1, at = 0.5, angle = Math.PI / 2) =>
  required(place(defaults, p, { host, at, angle }, k))
function orbit(config: Design = mount()) {
  const f = start(system(), 2, config, false)
  Object.assign(f, { rcs: true, throttle: 0, orbit: true, y: f.y + 85000 })
  f.vx = measure(f).circular
  return f
}
await test('RCS assemblies persist, carry their own wet mass and separate with the correct host', () => {
  const c = required(place(mount(), surge, { host: 3, angle: 0, at: 0.85 }, 4))
  assert.deepEqual(design(JSON.parse(JSON.stringify(c))), c)
  assert.equal(quickPoint(defaults, puff)?.host, 1)
  assert.equal(quickPoint({ ...defaults, upper: null }, puff)?.host, 1)
  const f = orbit(c),
    bare = orbit(defaults)
  near(
    stats(f.stages).mass - stats(bare.stages).mass,
    2 * (puff.capacity + puff.dry) + 4 * (surge.capacity + surge.dry),
  )
  const inertia = massProperties(f)
  assert.ok(inertia.roll > massProperties(bare).roll)
  near(inertia.mass, stats(f.stages).mass)
  assert.ok(stats(f.stages).dv < stats(bare.stages).dv)
  stage(f)
  f.stages[0].fuel *= 0.25
  assert.ok(massProperties(f).y > inertia.y)
  near(massProperties(f).mass, stats(f.stages).mass)
  stage(f)
  near(rcsSupply(f.stages).fuel, 2 * puff.capacity)
  near(massProperties(f).mass, stats(f.stages).mass)
  assert.ok(inertia.pitch > massProperties(f).pitch)
  const lower = orbit(mount(surge, 1, 3))
  stage(lower)
  stage(lower)
  assert.equal(lower.rcs, false)
  assert.equal(rcsSupply(lower.stages).capacity, 0)
})

await test('canopies and release joints contribute to attitude inertia until separated', () => {
  const config = [parts.separator[0], parts.chute[0], parts.chute[2]].reduce<Design>(
    (c, p) => required(install(c, p)),
    mount(),
  )
  const f = orbit(design(config))
  for (let i = 0; i < 4; i++) {
    const inertia = massProperties(f)
    near(inertia.mass, stats(f.stages).mass)
    assert.ok(inertia.pitch > 0 && inertia.yaw > 0 && inertia.roll > 0)
    if (!f.capsule) stage(f)
  }
  assert.ok(f.capsule)
  near(massProperties(f).mass, f.podMass)
})

await test('per-engine atmospheric performance agrees with launch estimates and vacuum mass flow', () => {
  for (const engine of [0, 1, 5, 9]) {
    const config = { ...defaults, engine, boost: 0 }
    const f = start(system(), 2, config, false)
    const perf = performanceAt(config, f.b)
    const e = parts.engine[engine]
    // Measure at sea level while ascending. A low-TWR engine at rest
    // would immediately touch down and cut thrust.
    f.vy = 1
    step(f, 1 / 60)
    near(required(f.thrust), perf.ratio * perf.mass * f.b.gravity)
    // Catalogue ratings refer to standard sea-level density.
    near(efficiency(e, 1.225), e.seaIsp / e.isp)
    near(efficiency(e, 0), 1)
    near(f.stages[0].full - f.stages[0].fuel, e.force / 60 / G0 / e.isp)
  }
})
await test('a balanced forward burn accelerates the entire stack and spends only block propellant', () => {
  for (const p of [puff, surge]) {
    const f = orbit(mount(p)),
      mass = stats(f.stages).mass
    const baseline = orbit(mount(p))
    const fuel = f.stages.map((s) => s.fuel)
    const dt = 1 / 60
    step(f, dt, 0, 0, 0, { surge: 1 })
    step(baseline, dt)
    near(f.vy - baseline.vy, (2 * p.force * dt) / mass)
    near(f.rate, 0)
    near(required(f.yawRate), 0)
    near(stats(f.stages).mass, mass - (2 * p.force * dt) / (G0 * p.isp))
    assert.deepEqual(
      f.stages.map((s) => s.fuel),
      fuel,
    )
    const before = rcsSupply(f.stages)
    step(f, 1)
    assert.deepEqual(rcsSupply(f.stages), before)
    assert.equal(f.jets, undefined)
  }
})

await test('off-axis thrust produces torque about the live centroid and roll uses opposed jets', () => {
  for (const sign of [-1, 1]) {
    const f = orbit(mount(puff, 1, 1, 0.5, (sign * Math.PI) / 2))
    const center = massProperties(f)
    const b = required(f.stages.at(-1)?.rcs?.[0])
    const impulse = fireRcs(f, center, 1, 0, 0, 0, 0, { surge: 1 })
    near(impulse.pitch, (center.x - b.x) * puff.force)
    assert.equal(Math.sign(impulse.pitch), -sign)
  }
  const f = orbit(),
    center = massProperties(f)
  const roll = fireRcs(f, center, 1, 0, 0, 0, 1)
  near(roll.roll, 2 * 1.35 * puff.force)
  near(Math.hypot(roll.x, roll.y, roll.z), 0)
  const light = orbit()
  stage(light)
  stage(light)
  step(f, 1 / 60, 0, 0, 1)
  step(light, 1 / 60, 0, 0, 1)
  assert.ok(light.rollRate != null && f.rollRate != null && light.rollRate > f.rollRate)
  near(light.rollRate / f.rollRate, center.roll / massProperties(light).roll, 0.003)
})

await test('body translation follows bank and heading, including yaw through vertical', () => {
  const f = orbit()
  const m = measure(f)
  const axes = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
  ]
  f.bank = Math.PI / 2
  near(inertialForce(f, m, axes[0]).z, -1)
  f.bank = 0
  f.yawRate = Math.PI / 2
  f.rollRate = 0
  rotateBody(f, 1)
  near(inertialForce(f, m, axes[1]).z, -1)
  near(inertialForce(f, m, axes[0]).x, 1)
  rotateBody(f, 1)
  near(inertialForce(f, m, axes[1]).y, -1)
})
await test('final partial impulse, pause, high warp, command gating and checkpoint replay', () => {
  const s = createSession()
  s.state.f = orbit()
  const send = (type: string, value?: unknown) => s.dispatch({ type, value })
  assert.ok(send('rcs'))
  assert.equal(send('slide', 1), false)
  assert.ok(send('rcs'))
  s.state.warp = 5000
  assert.ok(send('heave', -1))
  assert.equal(s.state.warp, 1)
  assert.ok(send('surge', 1))
  s.tick()
  const checkpoint: unknown = JSON.parse(JSON.stringify(s.snapshot()))
  assert.ok(isCheckpoint(checkpoint))
  const restored = createSession({ checkpoint })
  for (let i = 0; i < 15; i++) {
    s.tick()
    restored.tick()
  }
  assert.deepEqual(restored.snapshot(), s.snapshot())
  send('pause')
  assert.equal(send('surge', 1), false)
  send('pause')
  const before = rcsSupply(s.state.f.stages)
  s.tick()
  assert.deepEqual(rcsSupply(s.state.f.stages), before)
  const f = s.state.f
  for (const block of required(f.stages.at(-1)?.rcs)) block.fuel = 0.0001
  const jets = fireRcs(f, massProperties(f), 1, 0, 0, 0, 0, { surge: 1 })
  near(jets.y, 0.0002 * G0 * puff.isp)
  assert.equal(f.rcs, false)
  assert.equal(send('rcs'), false)
})

await test('a surface block can exhaust outward only, and the opposite block covers the missing direction', () => {
  for (const copies of [1, 2]) {
    const f = orbit(mount(puff, copies, 1, 0.5, 0))
    const { fuel } = rcsSupply(f.stages)
    const force = fireRcs(f, massProperties(f), 1, 0, 0, 0, 0, { heave: 1 })
    near(force.z, copies === 1 ? 0 : puff.force)
    near(force.x, 0)
    near(fuel - rcsSupply(f.stages).fuel, force.z / (G0 * puff.isp))
  }
})

await test('translation jets contribute to the manual node vector while the engines are off', () => {
  const session = createSession()
  const f = (session.state.f = orbit())
  assert.ok(session.dispatch({ type: 'node', value: { axis: 'normal', amount: 12 } }))
  assert.ok(session.dispatch({ type: 'slide', value: 1 }))
  const before = { ...required(f.manualBurn) }
  session.tick()
  const after = required(f.manualBurn)
  assert.equal(f.thrust, 0)
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z) > 0)
})

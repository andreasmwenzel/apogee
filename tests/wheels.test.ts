import { required } from '../src/required.ts'
import type { Design, Part } from '../src/vehicle/parts.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { defaults, measure, stage, start, stats, step, system } from '../src/flight/sim.ts'
import { wheelSystem } from '../src/flight/wheels.ts'
import { massProperties, rcsSupply } from '../src/flight/rcs.ts'
import { parts, design } from '../src/vehicle/parts.ts'
import { place, quickPoint } from '../src/vehicle/assembly.ts'
import { epochs } from '../src/world/ephemeris.ts'

const [axis, gyro] = parts.utility.filter((p) => p.shape === 'wheel')
const solar = required(parts.utility.find((p) => p.generation))
const battery = required(parts.utility.find((p) => p.battery))
const jets = required(parts.utility.find((p) => p.shape === 'rcs'))
const fit = (config: Design, part: Part, host = 1, angle = 0, copies = 1) =>
  required(place(config, part, { host, angle, at: 0.5 }, copies), 'Hardware must fit')
const orbital = { ...defaults, engine: null, tank: null, boost: 0, fins: 0 }
function orbit(config: Design = orbital, offset = epochs.noon) {
  const f = start(system(1, true, offset), 2, config, false)
  Object.assign(f, { orbit: true, throttle: 0, y: f.y + 92000 })
  f.vx = measure(f).circular
  return f
}
const dt = 1 / 60
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
await test('wheel torque and power follow the retained hardware through staging', () => {
  const config = fit(
    fit(fit(fit(defaults, axis, 1, 0, 2), gyro, 2), battery, 2, Math.PI),
    solar,
    1,
    Math.PI / 2,
  )
  assert.equal(quickPoint(defaults, axis)?.host, 1)
  assert.deepEqual(design(JSON.parse(JSON.stringify(config))), config)
  const f = orbit(config)
  const pod = parts.pod[defaults.pod]
  const before = wheelSystem(config, 3)
  assert.equal(before.torque, pod.torque + 2 * axis.torque + gyro.torque)
  assert.equal(before.battery, pod.battery + required(battery.battery))
  near(
    stats(f.stages).mass - stats(orbit(defaults).stages).mass,
    2 * axis.dry + gyro.dry + battery.dry + solar.dry,
  )
  f.wheelCharge = 0.35
  stage(f)
  assert.equal(wheelSystem(config, f.stages.length).torque, before.torque)
  stage(f)
  const after = wheelSystem(config, f.stages.length)
  assert.equal(after.torque, pod.torque + 2 * axis.torque)
  assert.equal(after.battery, pod.battery)
  assert.equal(after.generation, solar.generation)
  assert.equal(f.wheelCharge, 0.35)
  near(massProperties(f).mass, stats(f.stages).mass)
})
await test('all three wheel axes change angular rates without thrust, translation or propellant use', () => {
  const cfg = fit(orbital, jets, 1, 0, 2)
  const bare = orbit(cfg),
    upgraded = orbit(fit(cfg, axis, 1, Math.PI / 2, 2)),
    coast = orbit(cfg)
  const fuel = rcsSupply(bare.stages)
  step(bare, dt, 1, -1, 1)
  step(upgraded, dt, 1, -1, 1)
  step(coast, dt)
  assert.ok(bare.yawRate != null && bare.rollRate != null && upgraded.rollRate != null)
  assert.ok(bare.rate > 0 && bare.yawRate < 0 && bare.rollRate > 0)
  assert.ok(upgraded.rate > bare.rate && upgraded.rollRate > bare.rollRate)
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) near(bare[k], coast[k])
  assert.deepEqual(rcsSupply(bare.stages), fuel)
  assert.equal(bare.thrust, 0)
  const charge = required(bare.wheelCharge),
    rate = bare.rate
  assert.ok(charge < 1)
  step(bare, dt)
  assert.ok(required(bare.wheelCharge) < charge && bare.rate < rate)
})
await test('a partial final charge limits torque, then the craft spins freely until power returns', () => {
  const f = orbit()
  const inertia = massProperties(f)
  f.wheelCharge = 1e-6
  const energy = f.wheelCharge * wheelSystem(f.config).battery
  step(f, dt, 1)
  near(f.rate * inertia.pitch, energy * 25000)
  near(f.wheelCharge, 0)
  const rate = f.rate
  step(f, dt, -1)
  near(f.rate, rate)
  f.throttle = 1
  step(f, dt, -1)
  assert.ok(f.wheelCharge > 0 && f.rate < rate)
})
await test('solar wings recharge a coasting ship in sunlight and stop in eclipse', () => {
  const config = fit(orbital, solar)
  const day = orbit(config),
    night = orbit(config, epochs.night)
  day.wheelCharge = night.wheelCharge = 0
  step(day, dt)
  step(night, dt)
  assert.ok(day.wheelCharge > 0)
  assert.equal(night.wheelCharge, 0)
})
await test('turning off wheels persists through checkpoints and leaves RCS independently usable', () => {
  const s = createSession({ rotation: true, offset: epochs.noon })
  s.state.f = orbit(fit(orbital, jets, 1, 0, 2))
  s.state.f.wheelCharge = 0.6
  assert.ok(s.dispatch({ type: 'wheels' }))
  const restored = createSession({ checkpoint: s.snapshot() })
  const f = required(restored.state.f)
  restored.dispatch({ type: 'steer', value: 1 })
  restored.tick()
  assert.equal(f.rate, 0)
  assert.equal(f.wheels, false)
  assert.equal(f.wheelCharge, 0.6)
  const fuel = rcsSupply(f.stages).fuel
  assert.ok(restored.dispatch({ type: 'rcs' }))
  restored.tick()
  assert.ok(f.rate > 0 && rcsSupply(f.stages).fuel < fuel)
  assert.equal(f.wheelCharge, 0.6)
})
await test('attitude hold uses available torque and brakes a banked ship onto target', () => {
  const f = orbit()
  Object.assign(f, { hold: 'prograde', wheels: false, bank: 0.7 })
  step(f, dt)
  assert.equal(f.pitch, 0)
  f.wheels = true
  step(f, dt)
  assert.ok(f.pitch > 0 && f.pitch < 0.01)
  for (let i = 0; i < 900; i++) step(f, dt)
  assert.ok(Math.sin(f.pitch) * Math.cos(f.yaw) > 0.9999)
  assert.ok(Math.hypot(f.rate, required(f.yawRate)) < 0.001)
  assert.ok(required(f.wheelCharge) < 1)
})

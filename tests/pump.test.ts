import { secondsToSideEmpty } from '../src/flight/pump.ts'
import type { PumpDirection } from '../src/vehicle/assembly.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSession } from '../src/flight/session.ts'
import { parseCheckpoint } from '../src/flight/checkpoint.ts'
import { stage, start, stats, step, system, spendDeltaV, G0 } from '../src/flight/sim.ts'
import { engines } from '../src/flight/propulsion.ts'
import { massProperties } from '../src/flight/rcs.ts'
import { design, emptyDesign, parts } from '../src/vehicle/parts.ts'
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

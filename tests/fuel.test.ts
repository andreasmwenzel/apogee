import type { FeedMode } from '../src/vehicle/assembly.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSession } from '../src/flight/session.ts'
import { parseCheckpoint } from '../src/flight/checkpoint.ts'
import { stage, start, stats, step, system, spendDeltaV, G0 } from '../src/flight/sim.ts'
import { engines } from '../src/flight/propulsion.ts'
import { massProperties } from '../src/flight/rcs.ts'
import { fuelSource } from '../src/flight/fuel.ts'
import { build, design, emptyDesign, parts } from '../src/vehicle/parts.ts'
import { fit, mount } from './assembly-helpers.ts'

const motor = parts.engine[1]
const flow = motor.force / (G0 * motor.isp)
function craft(mode?: FeedMode) {
  const core = fit(fit(fit(emptyDesign(), parts.pod[0]), parts.tank[0]), motor)
  const tanks = mount(core, parts.tank[3], { host: 1, at: 0.5, angle: 0 }, 2)
  const made = fit(mount(tanks, motor, { host: 1, branch: 0 }), parts.separator[1])
  if (mode) made.nodes[1].sides[0].feed = mode
  return made
}
function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected)
}

await test('Three Vectors burn the same mass but leave different fuel at radial separation', () => {
  for (const [mode, sideLeft, coreLeft] of [
    ['outer', 0, 36000],
    ['closed', 8000, 28000],
    ['core', 24000, 12000],
    ['together', 14400, 21600],
  ] as const) {
    const config = craft(mode)
    const f = start(system(), 2, config, false)
    // Burn exactly 24 t. End with a fractional tick to sample the boundary.
    const duration = 24000 / (3 * flow)
    for (let i = 0; i < Math.floor(duration * 60); i++) step(f, 1 / 60)
    step(f, duration - Math.floor(duration * 60) / 60)
    const [side, core] = f.stages
    assert.ok(f.thrust)
    close(side.fuel, sideLeft)
    close(core.fuel, coreLeft)
    close(massProperties(f).mass, stats(f.stages).mass)
    const before = stats(f.stages).mass
    stage(f)
    close(before - stats(f.stages).mass, side.dry + sideLeft)
    close(f.stages[0].fuel, coreLeft)
    step(f, 1 / 60)
    close(f.stages[0].fuel, coreLeft - flow / 60)
    assert.equal(build(config)[0].fuel, 24000)
  }
})

await test('A partial tick switches to core supply and a starved tick scales all thrust', () => {
  const f = start(system(), 2, craft(), false)
  f.y += 150000
  const [side, core] = f.stages
  assert.equal(side.feed, 'outer')
  side.fuel = 1
  step(f, 1 / 60)
  assert.equal(side.fuel, 0)
  close(core.fuel, 36001 - (3 * flow) / 60)
  assert.equal(fuelSource(f.stages), 'core')
  assert.equal(stats(f.stages).thrust, 3 * motor.force)
  core.fuel = (3 * flow) / 120
  step(f, 1 / 60)
  close(f.thrust ?? 0, 1.5 * motor.force)
  assert.equal(core.fuel, 0)
  assert.deepEqual(engines(f.stages), [])
})

await test('Crossfeed respects delayed ignition and keeps estimates independent of live fuel', () => {
  for (const mode of ['outer', 'core', 'together'] as const) {
    const f = start(system(), 2, { ...craft(mode), airStart: true }, false)
    const before = structuredClone(f.stages)
    const { dv, thrust } = stats(f.stages)
    assert.deepEqual(f.stages, before)
    assert.equal(thrust, 2 * motor.force)
    assert.ok(spendDeltaV(f, 100))
    close(stats(f.stages).dv, dv - 100)
    const [side, core] = f.stages
    assert.equal(side.fuel < side.full, mode !== 'core')
    assert.equal(core.fuel < core.full, mode !== 'outer')
  }
})

await test('An older radial design stays isolated. Open feed survives a mid-burn save.', () => {
  const old = craft()
  delete old.nodes[1].sides[0].feed
  const f = start(system(), 2, design(old), false)
  step(f, 1 / 60)
  close(f.stages[1].fuel, 36000 - flow / 60)
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: craft('outer'), auto: false } }))
  s.tick()
  const checkpoint = parseCheckpoint(JSON.parse(JSON.stringify(s.snapshot())))
  assert.ok(checkpoint)
  const restored = createSession({ checkpoint })
  for (let i = 0; i < 60; i++) {
    s.tick()
    restored.tick()
  }
  assert.deepEqual(restored.snapshot(), s.snapshot())
  assert.equal(restored.state.f?.stages[1].fuel, 36000)
})

await test('Spending across radial separation preserves the remaining upper stage budget', () => {
  const f = start(system(), 2, fit(craft(), parts.upper[0]), false)
  const [side, core, upper] = f.stages
  assert.ok(upper.fuel > 0)
  const budget = stats(f.stages).dv
  const remaining = stats([upper]).dv
  assert.ok(spendDeltaV(f, budget - remaining / 2))
  assert.equal(f.stages[0], upper)
  close(stats(f.stages).dv, remaining / 2)
  side.fuel = core.fuel = 0
  close(stats([side, core, upper]).dv, remaining / 2)
})

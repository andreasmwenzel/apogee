import test from 'node:test'
import assert from 'node:assert/strict'
import { rehearse } from '../src/vehicle/rehearsal.ts'
import { system, start, defaults, stats, spendDeltaV, build } from '../src/flight/sim.ts'

await test('rehearsal reaches the selected orbit on an independent vehicle', () => {
  const bodies = system(1, true)
  const config = { ...defaults, target: 1.5 }
  const actual = start(bodies, 2, config)
  const old = structuredClone(actual)
  const trial = rehearse(bodies, 2, config)
  assert.deepEqual(actual, old)
  assert.ok(trial.orbit && trial.pe != null && trial.ap != null)
  assert.ok(trial.pe > bodies[2].H)
  assert.ok(Math.abs(trial.ap - 100800) < 1500)
  assert.ok(trial.steps.some((step) => step.name === 'Coast to apoapsis'))
  assert.ok(trial.steps.some((step) => step.name === 'Circularizing'))
})
await test('fuel loading and ignition order change weight and launch thrust', () => {
  const stack = build({ ...defaults, fill: 50 })
  assert.equal(stack[1].fuel, stack[1].full / 2)
  assert.equal(stack[0].fuel, stack[0].full)
  assert.ok(stats(stack).mass < stats(build(defaults)).mass)
  const trial = rehearse(system(), 2, { ...defaults, airStart: true })
  assert.ok(trial.ratio < 1)
  assert.equal(trial.samples.length, 0)
})
await test('vacuum budget and fuel expenditure agree through simultaneous and sequential burns', () => {
  for (const airStart of [true, false]) {
    const f = start(system(), 2, { ...defaults, airStart })
    const initial = stats(f.stages).dv
    const core = f.stages[1]
    const fuel = core.fuel
    assert.ok(spendDeltaV(f, 100))
    assert.equal(fuel === core.fuel, airStart)
    assert.ok(Math.abs(initial - stats(f.stages).dv - 100) < 1e-6)
    assert.ok(spendDeltaV(f, initial - 200))
    assert.equal(f.stages.length, 1)
    assert.ok(Math.abs(stats(f.stages).dv - 100) < 1e-6)
  }
})

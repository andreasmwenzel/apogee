import test from 'node:test'
import assert from 'node:assert/strict'
import { rehearse } from '../src/vehicle/rehearsal.ts'
import { install, parts } from '../src/vehicle/parts.ts'
import { system, start, defaults, stats, spendDeltaV, build } from '../src/flight/sim.ts'

await test('rehearsal measures a vertical climb on an independent vehicle', () => {
  const bodies = system()
  const config = defaults
  const actual = start(bodies, 2, config)
  const old = structuredClone(actual)
  const trial = rehearse(bodies, 2, config)
  assert.deepEqual(actual, old)
  assert.ok(trial.ap && trial.ap > bodies[2].H)
  assert.ok(trial.peakQ > 0)
  assert.ok(trial.steps.some((step) => step.name.endsWith('cutoff')))
  assert.ok(trial.samples.length > 1)
})
await test('a core-only vertical test burns delayed boosters unless separated first', () => {
  const trial = (sequence: string) =>
    rehearse(system(), 2, { ...defaults, stageOrder: sequence.split('/').map((row) => row.split('+')) })
  const delayed = trial('i2/i3/d2/d1+i1')
  const discarded = trial('i2/d2/i3/d1+i1')
  assert.deepEqual(
    delayed.steps.slice(0, 4).map((s) => s.name),
    ['Ignite core', 'Core stage cutoff', 'Boosters cutoff', 'Upper stage cutoff'],
  )
  assert.equal(delayed.steps.at(-1)?.dv, 0)
  assert.ok(!discarded.steps.some((s) => s.name === 'Boosters cutoff'))
  assert.ok(delayed.steps[3].t > discarded.steps[2].t)
})
await test('the vertical test coasts when pod separation precedes the last ignition', () => {
  const vehicle = install(defaults, parts.separator[0])
  assert.ok(vehicle)
  const trial = rehearse(system(), 2, {
    ...vehicle,
    stageOrder: [['i3', 'i2'], ['d2'], ['d1'], ['d0'], ['i1']],
  })
  assert.ok(trial.ap)
  assert.ok(!trial.steps.some((s) => s.name === 'Upper stage cutoff'))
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

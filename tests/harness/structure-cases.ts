import { relative } from '../../src/flight/rotation.ts'
import assert from 'node:assert/strict'
import { structure } from '../../src/flight/structure.ts'
import { cases, lastFrame, rig, scenarios, type Scenario } from './rig.ts'

export function select(name?: string, frames?: string[]) {
  const names = scenarios.filter((key) => name == null || name === key)
  assert.ok(names.length, 'Choose --case ' + scenarios.join(', '))
  const ticks = (frames ?? ['42', '95']).map((value) => {
    const tick = Number(value)
    assert.ok(
      /^\d+$/.test(value) && Number.isInteger(tick) && tick >= 0 && tick <= lastFrame,
      'Expected --frame 0 to ' + lastFrame,
    )
    return tick
  })
  return names.flatMap((scenario) => ticks.map((frame) => ({ scenario, frame })))
}

// Keep expectations independent of the solver. Node and Chrome also compare
// the exact requested frame, even if the caller skips the default checkpoints.
const expected: Record<Scenario, { lost: string[]; powered: boolean }> = {
  coast: { lost: [], powered: true },
  load: { lost: ['2-0-0'], powered: false },
  mirror: { lost: ['2-0-1'], powered: true },
  backup: { lost: ['2-0-0'], powered: true },
}
export function replay(scenario: Scenario, frame: number) {
  const trial = rig(scenario)
  // For this unbanked launch on +Y, the body right axis in world space
  // is (cos pitch, -sin pitch, 0). Check the flow direction independently.
  const { x, y } = relative(trial.f)
  const velocityRight = x * Math.cos(trial.f.pitch) - y * Math.sin(trial.f.pitch)
  const windward = structure(trial.f).fins.find((fin) => fin.x * velocityRight > 0)
  for (let i = 0; i < frame; i++) trial.tick()
  const data = trial.sample()
  const label = scenario + ' at frame ' + frame
  assert.ok(Math.abs(data.time - frame / 60) < 1e-8, label + ' stopped early')
  const lost = trial.f.finLosses?.map((loss) => loss.id) ?? []
  if (frame === 42) assert.deepEqual(lost, [], label)
  if (frame === 95) {
    assert.deepEqual(lost, expected[scenario].lost, label)
    if (lost.length) assert.equal(lost[0], windward?.id, label + ' lost the sheltered fin')
    assert.equal(data.thrust > 0, expected[scenario].powered, label)
    assert.equal(data.volts, expected[scenario].powered ? 28 : 0, label)
  }
  return { scenario, frame, inputs: cases[scenario], data }
}

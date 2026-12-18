// Compare the production step around the second root's failure threshold.
// Coast without the lab pump so only the integration interval changes.
import assert from 'node:assert/strict'
import { step, wrap } from '../../src/flight/sim.ts'
import { flightRig } from './rig.ts'

const frequencies = [60, 120, 240]
function coast(speed: number, hz: number) {
  const { f } = flightRig({ speed, angle: -0.55, backup: false })
  f.throttle = 0
  for (let frame = 0; frame < 4 * hz; frame++) step(f, 1 / hz)
  assert.ok(!f.end && Number.isFinite(f.pitch), speed + ' m/s at ' + hz + ' Hz')
  return { hz, pitch: f.pitch, losses: (f.finLosses ?? []).map(({ id, time }) => ({ id, time })) }
}

let trials = 0,
  differences = 0,
  maxPitchDegrees = 0,
  maxFirstLossMs = 0
for (let speed = 1200; speed <= 1700; speed += 2) {
  const runs = frequencies.map((hz) => coast(speed, hz))
  const reference = runs[runs.length - 1]
  trials++
  if (new Set(runs.map((r) => r.losses.map((loss) => loss.id).join(','))).size > 1) {
    differences++
    console.log(JSON.stringify({ speed, runs }))
  }
  for (const run of runs) {
    maxPitchDegrees = Math.max(maxPitchDegrees, (Math.abs(wrap(run.pitch - reference.pitch)) * 180) / Math.PI)
    const first = run.losses[0],
      target = reference.losses[0]
    if (first && first.id === target?.id)
      maxFirstLossMs = Math.max(maxFirstLossMs, 1000 * Math.abs(first.time - target.time))
  }
}
console.log(JSON.stringify({ frequencies, trials, differences, maxPitchDegrees, maxFirstLossMs }))

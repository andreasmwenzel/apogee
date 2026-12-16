import type { Body } from '../world/system.ts'
import type { Design } from './parts.ts'
import { start, stage, step, stats, measure, orbitTarget } from '../flight/sim.ts'
import { performanceAt } from '../flight/propulsion.ts'

// Simulate a separate flight with the production pilot at its normal tick.
// No UI clock, campaign events or player checkpoint are mutated.
export interface Rehearsal {
  target: number
  ratio: number
  steps: { name: string; t: number; alt: number; dv: number }[]
  samples: number[]
  peakQ: number
  vertical?: boolean
  ap?: number
  pe?: number
  orbit?: boolean
  warning?: string
}
export function rehearse(bodies: Body[], site: number, config: Design, vertical = false): Rehearsal {
  const b = bodies[site],
    perf = performanceAt(config, b)
  const result: Rehearsal = {
    target: orbitTarget(b, config),
    ratio: perf.ratio,
    steps: [],
    samples: [],
    peakQ: 0,
  }
  if (perf.ratio <= 1)
    return {
      ...result,
      warning: 'Thrust is below liftoff weight. Reduce fuel, change ignition or fit a stronger engine.',
    }
  const f = start(bodies, site, config, !vertical)
  const mark = (name: string) =>
    result.steps.push({ name, t: f.t, alt: measure(f).alt, dv: stats(f.stages).dv })
  mark(
    f.stages[0].airStart !== undefined
      ? f.stages[0].waiting
        ? 'Ignite core'
        : config.airStart
          ? 'Ignite boosters'
          : 'Ignite core and boosters'
      : 'Ignite ' + f.stages[0].name,
  )
  if (vertical) {
    result.target = b.H
    result.vertical = true
    for (let i = 0; i < 60 * 600 && !f.end; i++) {
      const powered = f.stages[0].fuel > 0
      step(f, 1 / 60)
      const m = measure(f)
      if (i % 60 === 0) result.samples.push(m.alt)
      result.peakQ = Math.max(result.peakQ, f.q)
      if (powered && !f.stages[0].fuel) {
        mark(f.stages[0].name + ' cutoff')
        if (f.stages.length > 1) stage(f)
      }
      if (m.vr < 0) break
    }
    result.ap = f.peak
    mark(f.end || 'Apogee')
    return result
  }
  for (let i = 0; i < 60 * 600 && !f.end && f.auto; i++) {
    const old = f.phase,
      n = f.stages.length
    step(f, 1 / 60)
    if (i % 60 === 0) result.samples.push(measure(f).alt)
    result.peakQ = Math.max(result.peakQ, f.q)
    if (f.stages.length < n) mark('Ignite ' + f.stages[0].name)
    if (f.phase !== old && ['Gravity turn', 'Coast to apoapsis', 'Circularizing'].includes(f.phase))
      mark(f.phase)
  }
  const m = measure(f)
  result.orbit = f.orbit && !f.auto && !f.end
  result.pe = m.pe
  result.ap = m.ap
  if (!result.orbit) result.warning = f.end || 'Insertion incomplete. Check stage thrust and propellant.'
  mark(result.orbit ? 'Orbit established' : 'End of rehearsal')
  return result
}

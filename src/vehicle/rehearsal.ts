import type { Body } from '../world/system.ts'
import type { Design } from './parts.ts'
import { start, step, stats, measure } from '../flight/sim.ts'
import { engines, fireStageGroup, performanceAt } from '../flight/propulsion.ts'
import { stageSequence } from './staging.ts'

// Simulate a separate flight at full throttle with separation at burnout.
// No UI clock, campaign events or player checkpoint are mutated.
export interface Rehearsal {
  atmosphere: number
  ratio: number
  steps: { name: string; t: number; alt: number; dv: number }[]
  samples: number[]
  peakQ: number
  ap?: number
  warning?: string
}
export function rehearse(bodies: Body[], site: number, config: Design): Rehearsal {
  const b = bodies[site],
    perf = performanceAt(config, b)
  const result: Rehearsal = {
    atmosphere: b.H,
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
  const f = start(bodies, site, config)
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

  for (let i = 0; i < 60 * 600 && !f.end; i++) {
    const active = f.stages[0].waiting ? f.stages[1] : f.stages[0]
    const powered = !!active?.fuel
    step(f, 1 / 60)
    const m = measure(f)
    if (i % 60 === 0) result.samples.push(m.alt)
    result.peakQ = Math.max(result.peakQ, f.q)
    if (powered && !active.fuel && !f.end) {
      mark(active.name + ' cutoff')
      // At burnout, advance through the planned propulsion actions until
      // a motor is firing again. Leave capsule recovery out of the climb.
      for (const group of stageSequence(f)) {
        const actions = group.filter((a) => !a.skipped && a.kind !== 'deploy' && a.rank > 0)
        if (!actions.length) continue
        fireStageGroup(f, actions)
        if (engines(f.stages).length) break
      }
    }
    if (m.vr < 0) break
  }
  result.ap = f.peak
  mark(f.end || (measure(f).vr < 0 ? 'Apogee' : 'End of test'))
  return result
}

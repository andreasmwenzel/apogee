import { start, step, stats, measure, orbitTarget } from './sim.js'
import { performanceAt } from './session.js'

// Simulate a separate flight with the production pilot at its normal tick.
// No UI clock, campaign events or player checkpoint are mutated.
export function rehearse(bodies, site, config) {
  const b = bodies[site],
    perf = performanceAt(config, b)
  const result = { target: orbitTarget(b, config), ratio: perf.ratio, steps: [], samples: [], peakQ: 0 }
  if (perf.ratio <= 1)
    return {
      ...result,
      warning: 'Thrust is below liftoff weight. Reduce fuel, change ignition or fit a stronger engine.',
    }
  const f = start(bodies, site, config, true)
  const mark = (name) => result.steps.push({ name, t: f.t, alt: measure(f).alt, dv: stats(f.stages).dv })
  mark(config.boost ? (config.airStart ? 'Ignite boosters' : 'Ignite core and boosters') : 'Ignite core')
  for (let i = 0; i < 60 * 600 && !f.end && f.auto; i++) {
    const old = f.phase,
      n = f.stages.length
    step(f, 1 / 60)
    if (i % 60 === 0) result.samples.push(measure(f).alt)
    result.peakQ = Math.max(result.peakQ, f.q)
    if (f.stages.length < n)
      mark(
        n === 3 ? (config.airStart ? 'Separate and ignite core' : 'Drop boosters') : 'Ignite orbital stage',
      )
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

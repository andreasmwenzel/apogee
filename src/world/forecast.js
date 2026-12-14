import { coast, period } from '../flight/maneuvers.js'
import { sunlight } from './ephemeris.js'
import { measure } from '../flight/sim.js'

// Use the same ephemeris, angular sizes and moving occultors as the renderer.
// Forecasts assume the current osculating orbit and no intervening maneuvers.
export function forecast(f) {
  if (!f.orbit || f.b.id === 0 || f.transfer || f.guidance || f.throttle || f.auto || f.docked) return
  const m = measure(f)
  if (!Number.isFinite(m.ap) || m.e >= 1 || f.b.children.some((c) => c.D - c.soi <= f.b.R + m.ap)) return
  const duration = period(f, m)
  const lit = (dt) => sunlight(f.bodies, f.b, f.t + dt, coast(f, dt)).visibility >= 0.5
  const pieces = []
  let from = 0,
    day = lit(0)
  for (let i = 1; i <= 96; i++) {
    let hi = (duration * i) / 96
    if (lit(hi) === day) continue
    let lo = (duration * (i - 1)) / 96
    for (let j = 0; j < 16; j++) {
      const mid = (hi + lo) / 2
      if (lit(mid) === day) lo = mid
      else hi = mid
    }
    pieces.push({ from, to: hi, day })
    from = hi
    day = !day
  }
  pieces.push({ from, to: duration, day })
  return { pieces, duration }
}

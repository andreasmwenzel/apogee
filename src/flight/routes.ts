import type { Body } from '../world/system.ts'
import type { Flight } from './sim.ts'
import { required } from '../required.ts'
// Patched-conic interplanetary guidance. Find an ejection that reaches the
// edge of the departure planet's sphere at the correct synodic phase.
import { clamp, measure, spendDeltaV, step, tau, wrap } from './sim.ts'
import { coast, period } from './maneuvers.ts'
import { canGuide } from './expedition.ts'

function ellipse(mu: number, r: number, to: number) {
  const a = (r + to) * 0.5
  return { speed: Math.sqrt(mu * (2 / r - 1 / a)), time: Math.PI * Math.sqrt(a ** 3 / mu) }
}
export function routeEstimate(f: Flight, target: Body) {
  if (!canGuide(f) || f.b.parent !== 0 || target.parent !== 0 || target === f.b) return
  const m = measure(f)
  if (m.e > 0.12 || m.inclination > 0.002 || m.ap > f.b.R * 0.6) return
  const b = f.b,
    sun = f.bodies[0]
  const leg = ellipse(sun.mu, b.D, target.D)
  const excess = leg.speed - b.rate * b.D
  const required = Math.sqrt(excess ** 2 + 2 * b.mu * (1 / m.r - 1 / b.soi))
  const dv = Math.hypot(required - m.vt, m.vr)
  const arrival = ellipse(sun.mu, target.D, b.D)
  const r = target.R * 1.35
  const capture =
    Math.abs(arrival.speed - target.rate * target.D) +
    ellipse(target.mu, r, target.soi).speed -
    Math.sqrt(target.mu / r)
  return { dv, capture, duration: leg.time, excess }
}
function tangent(f: Flight, v: number, charge = true) {
  const m = measure(f),
    x = m.ex * v,
    y = m.ey * v
  const dv = Math.hypot(f.vx - x, f.vy - y, f.vz)
  if (charge && dv > 1e-6 && !spendDeltaV(f, dv)) return false
  f.vx = x
  f.vy = y
  f.vz = 0
  f.align = true
  return true
}
function ejection(f: Flight, dt: number, excess: number) {
  const p = {
    ...f,
    ...coast(f, dt),
    t: f.t + dt,
    testFlight: undefined,
    chutes: structuredClone(f.chutes),
    stages: structuredClone(f.stages),
  }
  const speed = Math.sqrt(excess ** 2 + 2 * f.b.mu * (1 / measure(p).r - 1 / f.b.soi))
  tangent(p, speed, false)
  while (p.b === f.b && !p.end && p.t - f.t - dt < 4e6) step(p, escapeStep(p))
  if (p.b.id !== 0) return
  const pos = f.b.phase + p.t * f.b.rate
  const error = wrap(
    Math.atan2(p.vx - Math.cos(pos) * f.b.rate * f.b.D, p.vy + Math.sin(pos) * f.b.rate * f.b.D) -
      pos -
      (Math.sign(excess) * Math.PI) / 2,
  )
  return { p, speed, error }
}
const escapeStep = (f: Flight) =>
  clamp((Math.hypot(f.x, f.y, f.z) / Math.max(1, Math.hypot(f.vx, f.vy, f.vz))) * 0.005, 0.15, 60)
export function planRoute(f: Flight, target: Body) {
  const estimate = routeEstimate(f, target)
  if (!estimate) return
  const b = f.b,
    relativeRate = b.rate - target.rate
  const synodic = tau / Math.abs(relativeRate)
  const orbit = period(f)
  let dt =
    (wrap(target.phase + target.rate * (f.t + estimate.duration) - b.phase - b.rate * f.t - Math.PI) /
      relativeRate +
      synodic) %
    synodic
  for (let i = 0; i < 24; i++) {
    if (dt < 0) dt += synodic
    const attempt = ejection(f, dt, estimate.excess)
    if (!attempt) {
      dt += orbit
      continue
    }
    const { p, speed, error } = attempt
    if (Math.abs(error) > 0.006) {
      dt -= (error * orbit) / tau
      continue
    }
    const m = measure(p),
      leg = ellipse(p.b.mu, m.r, target.D)
    const miss = wrap(m.angle + Math.PI - target.phase - target.rate * (p.t + leg.time))
    if (Math.abs(miss) < (target.soi / target.D) * 0.7) {
      const correction = Math.hypot(leg.speed - m.vt, m.vr, m.vn)
      return { ...estimate, correction, speed, depart: f.t + dt, arrival: p.t + leg.time, escape: p.t }
    }
    dt -= miss / relativeRate
  }
}

export function routeDt(f: Flight, remaining: number) {
  const x = required(f.transfer)
  if (x.leg === 'Window') return Math.min(remaining, Math.max(0, required(x.depart) - f.t))
  if (x.leg === 'Escape') return Math.min(remaining, escapeStep(f))
  if (x.leg === 'Solar') return Math.min(remaining, 120)
  return Math.min(remaining, Math.max(0, required(x.eta) - f.t), escapeStep(f))
}
export function routeStep(f: Flight, dt: number) {
  const x = required(f.transfer),
    target = x.target
  function stop(reason: string) {
    f.transfer = null
    f.event = reason
  }
  if (x.leg === 'Window') {
    // Low parking orbits are clear of the atmosphere and satellite orbits.
    Object.assign(f, coast(f, dt))
    f.t += dt
    if (f.t >= required(x.depart) - 1e-6) {
      if (!tangent(f, required(x.speed))) return stop('Insufficient fuel for departure')
      x.leg = 'Escape'
      x.eta = x.escape
      f.event = 'Departure burn complete'
    }
    return
  }
  if (dt > 0) step(f, dt)
  if (x.leg === 'Escape' && f.b.id !== x.origin) {
    if (f.b.id !== 0) return stop('Unexpected encounter')
    const leg = ellipse(f.b.mu, measure(f).r, target.D)
    if (!tangent(f, leg.speed)) return stop('Insufficient fuel for injection')
    x.leg = 'Solar'
    x.eta = f.t + leg.time
    f.event = 'Interplanetary coast'
  } else if (x.leg === 'Solar') {
    if (f.b === target) {
      const leg = ellipse(target.mu, measure(f).r, target.R * 1.35)
      if (!tangent(f, leg.speed)) return stop('Insufficient fuel for capture')
      x.leg = 'Insertion'
      x.eta = f.t + leg.time
      f.event = 'Capture burn · ' + target.name
    } else if (f.b.id !== 0 || f.t > required(x.eta) + 86400) return stop('Destination encounter missed')
  } else if (x.leg === 'Insertion') {
    if (f.b !== target) return stop('Satellite encounter during insertion')
    if (f.t >= required(x.eta) - 1e-6) {
      if (!tangent(f, measure(f).circular)) return stop('Insufficient fuel for circularization')
      f.orbit = true
      stop('Arrival · ' + target.name + ' orbit')
    }
  }
}

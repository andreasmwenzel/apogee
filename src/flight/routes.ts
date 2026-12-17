import { coastPumps } from './pump.ts'
import type { Body } from '../world/system.ts'
import type { Flight } from './sim.ts'
import { required } from '../required.ts'
// Patched-conic interplanetary guidance. Find an ejection that reaches the
// edge of the departure planet's sphere at the correct synodic phase.
import { enterSphere, measure, step, trialFlight } from './sim.ts'
import { clamp, tau, transferEllipse, wrap } from './orbital-math.ts'
import { matchVelocity } from './propulsion.ts'
import { conicAt, nextCoastEvent } from './trajectory.ts'
import { coast, period } from './maneuvers.ts'
import { canGuide } from './expedition.ts'

export function routeEstimate(f: Flight, target: Body) {
  if (!canGuide(f) || f.b.parent !== 0 || target.parent !== 0 || target === f.b) return
  const m = measure(f)
  if (m.e > 0.12 || m.inclination > 0.002 || m.ap > f.b.R * 0.6) return
  const b = f.b,
    sun = f.bodies[0]
  const leg = transferEllipse(sun.mu, b.D, target.D)
  const excess = leg.speed - b.rate * b.D
  const required = Math.sqrt(excess ** 2 + 2 * b.mu * (1 / m.r - 1 / b.soi))
  const dv = Math.hypot(required - m.vt, m.vr)
  const arrival = transferEllipse(sun.mu, target.D, b.D)
  const r = target.R * 1.35
  const capture =
    Math.abs(arrival.speed - target.rate * target.D) +
    transferEllipse(target.mu, r, target.soi).speed -
    Math.sqrt(target.mu / r)
  return { dv, capture, duration: leg.time, excess }
}
function tangent(f: Flight, v: number, charge = true) {
  const m = measure(f),
    x = m.ex * v,
    y = m.ey * v
  if (charge) {
    if (!matchVelocity(f, x, y, 0)) return false
  } else Object.assign(f, { vx: x, vy: y, vz: 0 })
  f.align = true
  return true
}
function ejection(f: Flight, dt: number, excess: number) {
  const p = {
    ...trialFlight(f),
    ...coast(f, dt),
    t: f.t + dt,
  }
  const speed = Math.sqrt(excess ** 2 + 2 * f.b.mu * (1 / measure(p).r - 1 / f.b.soi))
  tangent(p, speed, false)
  const exit = nextCoastEvent(p, p.t, 4e6)
  if (exit.kind !== 'escape') return
  Object.assign(p, conicAt(p, exit.wait))
  p.t += exit.wait
  enterSphere(p, exit)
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
  // A moon can block one ejection. It will have moved by the next parking
  // orbit, so look either side of the window before waiting for another one.
  let window = dt,
    detour = 0
  const sidestep = () => {
    detour++
    if (detour > 8) {
      window += synodic
      detour = 0
    }
    dt = window + orbit * Math.ceil(detour / 2) * (detour % 2 ? 1 : -1)
  }
  for (let i = 0; i < 96; i++) {
    if (dt < 0) {
      dt += synodic
      window = dt
      detour = 0
    }
    const attempt = ejection(f, dt, estimate.excess)
    if (!attempt) {
      sidestep()
      continue
    }
    const { p, speed, error } = attempt
    if (Math.abs(error) > 0.006) {
      dt -= (error * orbit) / tau
      continue
    }
    const m = measure(p),
      leg = transferEllipse(p.b.mu, m.r, target.D)
    const miss = wrap(m.angle + Math.PI - target.phase - target.rate * (p.t + leg.time))
    if (Math.abs(miss) < (target.soi / target.D) * 0.7) {
      const correction = Math.hypot(leg.speed - m.vt, m.vr, m.vn)
      return { ...estimate, correction, speed, depart: f.t + dt, arrival: p.t + leg.time, escape: p.t }
    }
    if (detour) sidestep()
    else window = dt -= miss / relativeRate
  }
}

export function routeCost(plan: NonNullable<ReturnType<typeof planRoute>>) {
  return plan.dv + plan.capture + plan.correction
}

export function routeDt(f: Flight, remaining: number) {
  const x = required(f.transfer)
  if (x.leg === 'Window') return Math.min(remaining, Math.max(0, required(x.depart) - f.t))
  if (x.leg === 'Escape') return Math.min(remaining, escapeStep(f))
  if (x.leg === 'Solar') return Math.min(remaining, 120)
  return Math.min(remaining, Math.max(0, required(x.eta) - f.t), escapeStep(f))
}
export function routeStep(f: Flight, dt: number) {
  if (f.transfer?.leg === 'Window') {
    // Low parking orbits are clear of the atmosphere and satellite orbits.
    coastPumps(f.stages, dt)
    Object.assign(f, coast(f, dt))
    f.t += dt
  } else if (dt > 0) step(f, dt)
  directRoute(f)
}
// Decide whether the route acts at this instant, without moving the ship.
export function directRoute(f: Flight) {
  const x = required(f.transfer),
    target = x.target
  function stop(reason: string) {
    f.transfer = null
    f.event = reason
  }
  if (x.leg === 'Window') {
    if (f.t >= required(x.depart) - 1e-6) {
      if (!tangent(f, required(x.speed))) return stop('Insufficient fuel for departure')
      x.leg = 'Escape'
      x.eta = x.escape
      f.event = 'Departure burn complete'
    }
  } else if (x.leg === 'Escape' && f.b.id !== x.origin) {
    if (f.b.id !== 0) return stop('Unexpected encounter')
    const leg = transferEllipse(f.b.mu, measure(f).r, target.D)
    if (!tangent(f, leg.speed)) return stop('Insufficient fuel for injection')
    x.leg = 'Solar'
    x.eta = f.t + leg.time
    f.event = 'Interplanetary coast'
  } else if (x.leg === 'Solar') {
    if (f.b === target) {
      const leg = transferEllipse(target.mu, measure(f).r, target.R * 1.35)
      if (!tangent(f, leg.speed)) return stop('Insufficient fuel for capture')
      x.leg = 'Insertion'
      x.eta = f.t + leg.time
      f.event = 'Capture burn · ' + target.name
    } else if (f.b.id !== 0 || f.t >= required(x.eta) + 86400) return stop('Destination encounter missed')
  } else if (x.leg === 'Insertion') {
    if (f.b !== target) return stop('Satellite encounter during insertion')
    if (f.t >= required(x.eta) - 1e-6) {
      if (!tangent(f, measure(f).circular)) return stop('Insufficient fuel for circularization')
      f.orbit = true
      stop('Arrival · ' + target.name + ' orbit')
    }
  }
}

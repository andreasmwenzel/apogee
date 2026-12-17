import { required } from '../required.ts'
import type { Body } from '../world/system.ts'
import { transferEllipse, wrap } from './orbital-math.ts'
import { spendDeltaV } from './propulsion.ts'
import { measure, step, type Flight, type Measurement } from './sim.ts'

// Guided transfers use instantaneous burns. Between burns the regular physics
// integrator flies the ship, including encounters with other moons.
export function planTransfer(f: Flight, target: Body) {
  const m = measure(f)
  if (
    !f.orbit ||
    f.auto ||
    f.docked ||
    f.guidance ||
    f.transfer ||
    f.node ||
    f.manualBurn ||
    target.parent !== f.b.id ||
    !target.parent ||
    m.vt < 0 ||
    m.inclination > 0.002 ||
    m.ap + f.b.R > target.D * 0.5
  )
    return
  const { speed: v, time: duration } = transferEllipse(f.b.mu, m.r, target.D)
  const phase = wrap(m.angle + Math.PI - target.phase - target.rate * (f.t + duration))
  const dv = Math.hypot(m.vr, v - m.vt, m.vn)
  const capture = target.rate * target.D - (v * m.r) / target.D + Math.sqrt(target.mu / (1.3 * target.R))
  return { v, duration, phase, dv, capture }
}
function impulse(f: Flight, m: Measurement, vt: number) {
  const dv = Math.hypot(m.vr, vt - m.vt, m.vn)
  if (dv && !spendDeltaV(f, dv)) return false
  f.vx = vt * m.ex
  f.vy = vt * m.ey
  f.vz = 0
  f.align = true
  return true
}
export function transferStep(f: Flight, dt: number) {
  const x = required(f.transfer),
    target = x.target
  const abort = (reason: string) => {
    f.transfer = null
    f.event = reason
  }
  if (x.leg === 'Wait') {
    // Search for the next departure with the moon at the opposite apsis on arrival.
    const plan = planTransfer({ ...f, transfer: null }, target)
    if (!plan) return abort('Departure orbit lost')
    if (Math.abs(plan.phase) < 0.002) {
      if (!impulse(f, measure(f), plan.v)) return abort('Insufficient fuel for transfer')
      x.leg = 'Cruise'
      x.eta = f.t + plan.duration
      f.event = 'Departure burn complete'
    }
  }
  step(f, dt)
  if (!f.transfer) return
  if (x.leg === 'Cruise') {
    if (f.b === target) {
      const m = measure(f)
      const leg = transferEllipse(target.mu, m.r, target.R * 1.3)
      if (!impulse(f, m, leg.speed)) return abort('Insufficient fuel for capture')
      x.leg = 'Capture'
      x.eta = f.t + leg.time
      f.event = target.name + ' capture burn'
    } else if (f.b.id !== target.parent || f.t > required(x.eta) + 100)
      return abort('Trajectory missed ' + target.name)
  }
  if (x.leg === 'Capture' && f.t >= required(x.eta)) {
    const m = measure(f)
    if (!impulse(f, m, m.circular)) return abort('Insufficient fuel to circularize')
    f.transfer = null
    f.event = 'Arrival · ' + target.name + ' orbit'
  }
}

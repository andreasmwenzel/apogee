import { required } from '../required.ts'
import type { Flight } from './sim.ts'
import { transferSpeed } from './orbital-math.ts'
import { canPlan } from './maneuvers.ts'
import { terrainAt } from '../world/surface.ts'
// The same patched-conic propagator is used during guidance and manual flight.
// All velocities are in the current primary's inertial frame.
import { clamp, measure, stats, spendDeltaV, position, step, trialFlight, wrap, tau, stage } from './sim.ts'

function manualFlight(f: Flight) {
  return (
    f &&
    !f.auto &&
    !f.guidance &&
    !f.transfer &&
    !f.node &&
    !f.manualBurn &&
    !f.landed &&
    !f.docked &&
    !f.end &&
    !f.capsule
  )
}
export function canDeployGear(f: Flight) {
  return manualFlight(f) && !f.gearBroken && ![0, 4].includes(f.b.id)
}
export function canGuide(f: Flight) {
  return canPlan(f) && !f.node && !f.manualBurn && !f.landed
}
export function canLand(f: Flight) {
  if (!canGuide(f) || f.b.H || f.b.id === 0) return false
  const m = measure(f)
  const { thrust, mass } = stats(f.stages)
  return m.ap < f.b.R && thrust > mass * m.g * 1.3
}
export function canRelaunch(f: Flight) {
  if (!f.landed || f.eva || f.capsule) return false
  const { thrust, mass } = stats(f.stages)
  return thrust > mass * f.b.gravity
}
export function canReturn(f: Flight) {
  if (!canGuide(f) || !stats(f.stages).dv || (f.b.parent !== 2 && f.b.id !== 2)) return false
  const m = measure(f)
  return m.inclination < 0.002 && m.e < 0.12
}

function setTangent(f: Flight, speed: number, radial = 0) {
  const m = measure(f)
  const dv = Math.hypot(m.vt - speed, m.vr - radial, m.vn)
  if (dv > 1e-6 && !spendDeltaV(f, dv)) return false
  f.vx = m.ex * speed + m.ux * radial
  f.vy = m.ey * speed + m.uy * radial
  f.vz = m.uz * radial
  f.orbit = false
  return true
}

function stop(f: Flight, reason: string) {
  delete f.guidance
  f.throttle = 0
  f.event = reason
}

// Shoot a prograde hyperbola from low lunar orbit. Integrate once in a
// disposable copy to find the outgoing asymptote and the moon's travel time.
function departure(f: Flight) {
  const moon = f.b,
    home = f.bodies[2],
    m = measure(f)
  const target = home.R + home.H * 0.47
  const exit = moon.rate * moon.D - transferSpeed(home.mu, moon.D, target)
  const v = Math.sqrt(exit ** 2 + 2 * moon.mu * (1 / m.r - 1 / moon.soi))
  const probe = {
    ...trialFlight(f),
    guidance: null,
  }
  if (!setTangent(probe, v)) return null
  while (probe.b === moon && probe.t - f.t < 50000 && !probe.end) step(probe, 1)
  if (probe.b !== home) return null
  const pos = position(moon, probe.t)
  const bearing = Math.atan2(probe.vx - pos.vx, probe.vy - pos.vy)
  const phase = wrap(bearing - (moon.phase + moon.rate * probe.t - Math.PI / 2))
  return { v, phase }
}
export function startGuide(f: Flight, action: string) {
  if (action === 'land' && canLand(f)) {
    f.guidance = 'Braking'
    f.gear = !f.gearBroken
  } else if (action === 'return' && canReturn(f)) {
    if (f.b.id === 2) {
      const m = measure(f),
        target = f.b.R + f.b.H * 0.47
      const v = transferSpeed(f.b.mu, m.r, target)
      if (!setTangent(f, v)) return false
      f.guidance = 'Homebound'
    } else {
      const solution = departure(f)
      if (!solution) return false
      f.guidance = 'Departure window'
      f.departure = { ...solution, angle: measure(f).angle, t: f.t }
    }
  } else return false
  f.hold = null
  f.align = false
  return true
}
function descend(f: Flight, dt: number) {
  if (!f.stages[0].fuel && f.stages.length > 1) stage(f)
  const m = measure(f),
    { mass, thrust } = stats(f.stages)
  if (!thrust) return stop(f, 'Propellant depleted')
  // Match horizontal velocity first. Then follow a stopping-distance
  // envelope with reserve thrust for gravity and final corrections.
  const a = thrust / mass
  const radar = m.alt - terrainAt(f.b, m, f.t)
  const safe = Math.sqrt(Math.max(0, 2 * Math.min(4, (a - m.g) * 0.48) * radar))
  const descent = Math.min(safe, Math.max(0.75, radar * 0.24), 220)
  const east = m.vt + f.b.wz * m.r
  const lateral = Math.min(a * 0.88, Math.hypot(east, m.vn) * 1.6)
  const up = Math.max(0, m.g - m.horizontal ** 2 / m.r + (-descent - m.vr) * 1.4)
  f.yaw = Math.atan2(-m.vn, -east)
  const target = Math.atan2(lateral, up)
  f.pitch += clamp(wrap(target - f.pitch), -dt * 1.1, dt * 1.1)
  f.throttle = Math.abs(wrap(target - f.pitch)) < 0.08 ? clamp(Math.hypot(up, lateral) / a) : 0
  f.guidance = Math.abs(east) > 5 ? 'Braking' : radar > 600 ? 'Descent' : 'Touchdown'
}

export function guidanceStep(f: Flight, dt: number) {
  const phase = f.guidance
  if (!phase) return
  if (['Braking', 'Descent', 'Touchdown'].includes(phase)) descend(f, dt)
  if (phase === 'Departure window') {
    const d = required(f.departure),
      m = measure(f)
    const error = wrap(d.phase + m.angle - d.angle - f.b.rate * (f.t - d.t))
    if (Math.abs(error) < 0.005) {
      // Refine at the current radius for slightly eccentric parking orbits.
      const plan = departure(f)
      if (!plan) return stop(f, 'No fuel for departure')
      if (Math.abs(plan.phase) < 0.005) {
        if (!setTangent(f, plan.v)) return stop(f, 'No fuel for departure')
        f.guidance = 'Lunar escape'
        f.event = 'Departure burn complete'
      } else f.departure = { ...plan, angle: m.angle, t: f.t }
    } else if (f.t - d.t > 2 * tau * Math.sqrt(m.r ** 3 / f.b.mu)) return stop(f, 'Departure window missed')
  }
  const b = f.b
  if (phase === 'Homebound' && measure(f).alt < f.b.H + 8000 && measure(f).vr < 0) {
    stop(f, 'Entry trajectory set · Stage manually')
  }
  step(f, dt)
  if (f.end || f.landed) {
    delete f.guidance
    return
  }
  if (b !== f.b) {
    if (phase !== 'Lunar escape' || f.b.id !== 2) return stop(f, 'Unexpected encounter')
    // At the sphere crossing, adjust the transverse velocity to target a
    // particular periapsis while preserving the actual radial component.
    const m = measure(f),
      rp = f.b.R + f.b.H * 0.47
    const vt = Math.sqrt((m.vr ** 2 + 2 * f.b.mu * (1 / rp - 1 / m.r)) / ((m.r / rp) ** 2 - 1))
    if (!setTangent(f, vt, m.vr)) return stop(f, 'No fuel for course correction')
    f.guidance = 'Homebound'
    f.event = 'Course corrected · Terra entry corridor'
  }
  if (f.guidance) f.phase = f.guidance
}

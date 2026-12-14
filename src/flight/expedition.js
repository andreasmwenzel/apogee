import { relative } from './rotation.js'
import { terrainAt } from '../world/surface.js'
// The same patched-conic propagator is used during guidance and manual flight.
// All velocities are in the current primary's inertial frame.
import { clamp, measure, stats, spendDeltaV, position, step, wrap, tau, stage } from './sim.js'

function manualFlight(f) {
  return (
    f && !f.auto && !f.guidance && !f.transfer && !f.node && !f.landed && !f.docked && !f.end && !f.capsule
  )
}
export function canDeployGear(f) {
  return manualFlight(f) && ![0, 2, 4].includes(f.b.id)
}
export function canRecover(f) {
  if (!manualFlight(f) || f.b.id !== 2 || (f.throttle && stats(f.stages).thrust > 0)) return false
  const m = measure(f)
  return m.pe < f.b.H && m.vr < 0 && m.alt > 600
}
export function canGuide(f) {
  if (!f || f.end || f.auto || f.transfer || f.node || f.throttle || f.guidance) return false
  return f.orbit && !f.landed && !f.docked
}
export function canLand(f) {
  if (!canGuide(f) || f.b.H || f.b.id === 0) return false
  const m = measure(f)
  return m.ap < f.b.R && stats(f.stages).thrust > stats(f.stages).mass * m.g * 1.3
}
export function canReturn(f) {
  if (!canGuide(f) || (f.b.parent !== 2 && f.b.id !== 2)) return false
  const m = measure(f)
  return m.inclination < 0.002 && m.e < 0.12
}

function setTangent(f, speed, radial = 0) {
  const m = measure(f)
  const dv = Math.hypot(m.vt - speed, m.vr - radial, m.vn)
  if (dv > 1e-6 && !spendDeltaV(f, dv)) return false
  f.vx = m.ex * speed + m.ux * radial
  f.vy = m.ey * speed + m.uy * radial
  f.vz = m.uz * radial
  f.orbit = false
  return true
}

function stop(f, reason) {
  delete f.guidance
  f.throttle = 0
  f.event = reason
}

// Shoot a prograde hyperbola from low lunar orbit. Integrate once in a
// disposable copy to find the outgoing asymptote and the moon's travel time.
function departure(f) {
  const moon = f.b,
    home = f.bodies[2],
    m = measure(f)
  const target = home.R + home.H * 0.47
  const exit = moon.rate * moon.D - Math.sqrt((2 * home.mu * target) / (moon.D * (target + moon.D)))
  const v = Math.sqrt(exit ** 2 + 2 * moon.mu * (1 / m.r - 1 / moon.soi))
  const probe = { ...f, testFlight: undefined, stages: structuredClone(f.stages), guidance: null }
  if (!setTangent(probe, v)) return null
  while (probe.b === moon && probe.t - f.t < 50000 && !probe.end) step(probe, 1)
  if (probe.b !== home) return null
  const pos = position(moon, probe.t)
  const bearing = Math.atan2(probe.vx - pos.vx, probe.vy - pos.vy)
  const phase = wrap(bearing - (moon.phase + moon.rate * probe.t - Math.PI / 2))
  return { v, phase }
}
export function startGuide(f, action) {
  if (action === 'entry' && canRecover(f)) {
    f.throttle = 0
    f.guidance = 'Homebound'
  } else if (action === 'land' && canLand(f)) {
    f.guidance = 'Braking'
    f.gear = true
  } else if (action === 'return' && canReturn(f)) {
    if (f.b.id === 2) {
      const m = measure(f),
        target = f.b.R + f.b.H * 0.47
      const v = Math.sqrt((2 * f.b.mu * target) / (m.r * (target + m.r)))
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
function descend(f, dt) {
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

export function guidanceStep(f, dt) {
  const phase = f.guidance
  if (['Braking', 'Descent', 'Touchdown'].includes(phase)) descend(f, dt)
  if (phase === 'Departure window') {
    const d = f.departure,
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
    f.guidance = 'Entry'
    f.capsule = true
    f.shield = 48
    f.gear = false
    f.stages = [{ name: 'Return capsule', dry: f.podMass, fuel: 0, full: 0, force: 0, isp: 1 }]
    f.hold = 'retrograde'
    f.event = 'Capsule separated · heat shield forward'
  }
  if (f.guidance === 'Entry' && relative(f).v < 160 && measure(f).alt < 4500) {
    f.guidance = 'Parachute'
    f.chute = 0.01
    f.event = 'Reefed parachute deployed'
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

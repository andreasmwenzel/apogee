import type { Flight, OrbitalState, Maneuver } from './sim.ts'
import { finite } from '../validation.ts'
import { clamp } from './orbital-math.ts'
import { required } from '../required.ts'
import { measure, tau, wrap, spendDeltaV, stableOrbit } from './sim.ts'

export function orbitGeometry(f: OrbitalState) {
  const m = measure(f)
  if (m.horizontal < 0.001) return
  const angle = Math.atan2((m.vr * m.horizontal * m.r) / f.b.mu, m.p / m.r - 1)
  const T = [
    (f.vx - m.ux * m.vr) / m.horizontal,
    (f.vy - m.uy * m.vr) / m.horizontal,
    (f.vz - m.uz * m.vr) / m.horizontal,
  ]
  function point(a: number) {
    const r = m.p / (1 + m.e * Math.cos(a))
    if (r < f.b.R || !Number.isFinite(r)) return null
    const c = r * Math.cos(a - angle),
      s = r * Math.sin(a - angle)
    return { x: m.ux * c + T[0] * s, y: m.uy * c + T[1] * s, z: m.uz * c + T[2] * s }
  }
  return { point, m, angle, T }
}

export function canPlan(f: Flight) {
  return (
    !!f?.orbit && !f.manualBurn && !f.end && !f.auto && !f.transfer && !f.guidance && !f.docked && !f.throttle
  )
}

export function period(f: OrbitalState, m = measure(f)) {
  return tau * Math.sqrt(((f.b.R + m.ap + f.b.R + m.pe) / 2) ** 3 / f.b.mu)
}

// Convert a point on the displayed conic to time via mean anomaly. Equal
// angles cover very different flight times near periapsis and apoapsis.
function mean(e: number, a: number) {
  const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(a), e + Math.cos(a))
  return E - e * Math.sin(E)
}

export function timeToAngle(f: OrbitalState, a: number) {
  const { angle, m } = required(orbitGeometry(f), 'A maneuver requires angular momentum')
  const duration = period(f, m)
  const eta = (((mean(m.e, a) - mean(m.e, angle) + tau) % tau) * duration) / tau
  return eta < 0.05 ? eta + duration : eta
}

export function coast(f: OrbitalState, dt: number) {
  const { m, angle, T, point } = required(orbitGeometry(f), 'A maneuver requires angular momentum')
  const e = m.e,
    M = wrap(mean(e, angle) + (tau * dt) / period(f, m))
  let E = e < 0.8 ? M : M < 0 ? -Math.PI : Math.PI
  for (let i = 0; i < 20; i++) {
    const correction = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
    E -= correction
    if (Math.abs(correction) < 1e-12) break
  }
  const a = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e)
  const speed = Math.sqrt(f.b.mu / m.p)
  // Resolve the conic velocity onto the initial radial and tangent vectors.
  const u = speed * (e * Math.sin(angle) - Math.sin(a - angle))
  const t = speed * (e * Math.cos(angle) + Math.cos(a - angle))
  return {
    b: f.b,
    ...required(point(a), 'Coast intersects surface'),
    vx: m.ux * u + T[0] * t,
    vy: m.uy * u + T[1] * t,
    vz: m.uz * u + T[2] * t,
  }
}

export function cost(node: Maneuver) {
  return Math.hypot(node.prograde, node.radial, node.normal)
}

// Orthonormal burn frame: P along velocity, N along angular momentum,
// R = P × N. This also works on inclined, eccentric and retrograde orbits.
function velocity(f: OrbitalState, node: Maneuver) {
  const { m, T } = required(orbitGeometry(f), 'A maneuver requires angular momentum')
  const { ux, uy, uz } = m
  const u = (node.prograde * m.vr + node.radial * m.horizontal) / m.v
  const t = (node.prograde * m.horizontal - node.radial * m.vr) / m.v
  return {
    vx: f.vx + ux * u + T[0] * t + (uy * T[2] - uz * T[1]) * node.normal,
    vy: f.vy + uy * u + T[1] * t + (uz * T[0] - ux * T[2]) * node.normal,
    vz: f.vz + uz * u + T[2] * t + (ux * T[1] - uy * T[0]) * node.normal,
  }
}

type Cursor = OrbitalState & { node?: Maneuver; t: number }
export function predict(f: Cursor) {
  const at = coast(f, required(f.node).at - f.t)
  const after = { ...at, ...velocity(at, required(f.node)) }
  return { at, after, path: orbitGeometry(after), result: measure(after) }
}

// Freeze the intended direction in inertial space before the first impulse.
// Recomputing it from the changing orbit would move the target during the burn.
export function burnTarget(f: Flight) {
  if (f.manualBurn) return f.manualBurn
  if (!f.node || cost(f.node) < minBurn) return
  const { at, after } = predict(f)
  return { x: after.vx - at.vx, y: after.vy - at.vy, z: after.vz - at.vz, at: f.node.at, next: f.node.next }
}

export function trackBurn(f: Flight) {
  if (!f.node || f.node.armed || !canPlan(f)) return false
  const target = burnTarget(f)
  if (!target) return false
  f.manualBurn = target
  delete f.node
  return true
}

export function circularize(f: Cursor) {
  const m = measure(coast(f, required(f.node).at - f.t))
  return {
    prograde: (m.circular * m.horizontal) / m.v - m.v,
    radial: (-m.circular * m.vr) / m.v,
    normal: 0,
  }
}

export function burn(f: Flight) {
  if (!f.node || !canPlan(f) || !spendDeltaV(f, cost(f.node))) return false
  Object.assign(f, velocity(f, f.node))
  f.hold = null
  f.align = true
  const m = measure(f)
  f.orbit = stableOrbit(f.b, m)
  f.phase = f.orbit ? 'In orbit' : 'Coasting'
  f.topSpeed = Math.max(f.topSpeed, m.v)
  return true
}

// Absolute mission time on the head, relative coast durations on successors.
// The editor works on the last leg. Every preview starts at its predecessor's
// post-burn state, including the new orbital plane.
export function sequence(f: Flight) {
  const legs = []
  let cursor: Cursor = f,
    total = 0,
    eta = 0
  while (cursor.node) {
    const prediction = predict(cursor)
    const dv = cost(cursor.node)
    eta += cursor.node.at - cursor.t
    total += dv
    legs.push({ cursor, prediction, dv, total, eta })
    if (!stableOrbit(f.b, prediction.result)) break
    cursor = { ...prediction.after, t: 0, node: cursor.node.next }
  }
  return legs
}

export const maxBurns = 6
export const minBurn = 0.001
export const maxComponent = 100000
export const minEta = 0.1

export function appendNode(f: Flight) {
  if (!canPlan(f) || !f.node || f.node.armed) return false
  const legs = sequence(f)
  const { cursor, prediction, dv } = required(legs.at(-1))
  if (legs.length >= maxBurns || dv < minBurn || !stableOrbit(f.b, prediction.result)) return false
  required(cursor.node).next = {
    at: period(prediction.after) / 2,
    prograde: 0,
    radial: 0,
    normal: 0,
    armed: false,
  }
  return true
}

export function editNode(f: Flight, value: unknown) {
  if (!canPlan(f) || f.node?.armed) return false
  const cursor = f.node ? required(sequence(f).at(-1)).cursor : f
  const node = cursor.node ?? {
    prograde: 0,
    normal: 0,
    radial: 0,
    at: f.t + period(f) / 4,
    armed: false,
  }
  if (value) {
    if (typeof value !== 'object' || !('axis' in value) || !('amount' in value)) return false
    const { axis, amount } = value
    if (!finite(amount)) return false
    if (axis === 'angle') node.at = cursor.t + timeToAngle(cursor, amount)
    else if (axis === 'eta') node.at = cursor.t + clamp(amount, minEta, period(cursor))
    else if (
      (axis === 'prograde' || axis === 'normal' || axis === 'radial') &&
      Math.abs(amount) <= maxComponent
    )
      node[axis] = amount
    else return false
  }
  cursor.node = node
  return true
}

export function burnWarp(eta: number) {
  return clamp(Math.ceil(eta / 5), 1, 5000)
}

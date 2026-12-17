import type { Body } from '../world/system.ts'
import type { OrbitalState } from './sim.ts'
import { position, tau } from './orbital-math.ts'

// Free flight follows one conic until it leaves a sphere of influence, enters
// another or reaches air. Evaluate that conic at any instant and solve for
// those instants directly. Times are seconds from the given state.

// Seconds of rounding to forgive when a ship lands on a solved instant.
export const past = 1e-3

function stumpff(z: number) {
  if (z > 1e-3) {
    const s = Math.sqrt(z)
    return { c: (2 * Math.sin(s / 2) ** 2) / z, s: (s - Math.sin(s)) / (z * s) }
  }
  if (z < -1e-3) {
    const s = Math.sqrt(-z)
    return { c: (2 * Math.sinh(s / 2) ** 2) / -z, s: (Math.sinh(s) - s) / (-z * s) }
  }
  return {
    c: 1 / 2 - z / 24 + (z * z) / 720 - z ** 3 / 40320,
    s: 1 / 6 - z / 120 + (z * z) / 5040 - z ** 3 / 362880,
  }
}

// Universal variables cover bound and escaping paths with one equation.
export function conicAt(f: OrbitalState, dt: number): OrbitalState {
  const { b, x, y, z, vx, vy, vz } = f
  const r0 = Math.hypot(x, y, z),
    root = Math.sqrt(b.mu),
    sigma = (x * vx + y * vy + z * vz) / root
  const alpha = 2 / r0 - (vx * vx + vy * vy + vz * vz) / b.mu
  if (alpha > 0) dt %= tau / (root * alpha ** 1.5)
  if (!dt) return { b, x, y, z, vx, vy, vz }
  const target = root * dt
  const at = (u: number) => {
    const k = stumpff(alpha * u * u)
    return {
      ...k,
      time: sigma * u * u * k.c + (1 - alpha * r0) * u ** 3 * k.s + r0 * u,
      r: u * u * k.c + sigma * u * (1 - alpha * u * u * k.s) + r0 * (1 - alpha * u * u * k.c),
    }
  }
  // Time grows monotonically with the anomaly. Bracket the root so Newton
  // cannot run away on a steep escape.
  let low = 0,
    high = Math.sign(dt) * (alpha > 0 ? tau / Math.sqrt(alpha) : Math.sqrt(r0))
  // An escape's time grows exponentially with the anomaly. Grow the bracket
  // from the orbit's own scale to keep Newton close to the root.
  if (alpha <= 0) while (Math.abs(at(high).time) < Math.abs(target)) high *= 2
  let u = alpha > 0 ? target * alpha : high / 2
  if ((u - low) * (u - high) > 0) u = (low + high) / 2
  let k = at(u)
  for (let i = 0; i < 80; i++) {
    const error = k.time - target
    if (Math.abs(error) <= 1e-15 * Math.abs(target)) break
    if (error * Math.sign(dt) > 0) high = u
    else low = u
    let next = u - error / k.r
    if (!((next - low) * (next - high) < 0)) next = (low + high) / 2
    if (Math.abs(next - u) <= 1e-15 * Math.abs(u)) break
    u = next
    k = at(u)
  }
  const F = 1 - (u * u * k.c) / r0,
    G = dt - (u ** 3 * k.s) / root
  const X = F * x + G * vx,
    Y = F * y + G * vy,
    Z = F * z + G * vz
  const r = Math.hypot(X, Y, Z)
  const Fd = (root * u * (alpha * u * u * k.s - 1)) / (r * r0),
    Gd = 1 - (u * u * k.c) / r
  return { b, x: X, y: Y, z: Z, vx: Fd * x + Gd * vx, vy: Fd * y + Gd * vy, vz: Fd * z + Gd * vz }
}

function shape(f: OrbitalState) {
  const { b, x, y, z, vx, vy, vz } = f
  const r = Math.hypot(x, y, z),
    rv = x * vx + y * vy + z * vz
  const a = 1 / (2 / r - (vx * vx + vy * vy + vz * vz) / b.mu)
  const n = Math.sqrt(b.mu / Math.abs(a) ** 3)
  const along = 1 - r / a,
    across = rv / Math.sqrt(b.mu * Math.abs(a))
  const bound = a > 0
  const e = Math.sqrt(Math.max(0, bound ? along ** 2 + across ** 2 : along ** 2 - across ** 2))
  // Seconds between periapsis and the outbound crossing of a radius.
  const toRadius = (radius: number) => {
    const c = (1 - radius / a) / e
    if (c >= 1 === bound) return 0
    if (bound) {
      if (c <= -1) return Math.PI / n
      const E = Math.acos(c)
      return (E - e * Math.sin(E)) / n
    }
    const H = Math.acosh(c)
    return (e * Math.sinh(H) - H) / n
  }
  const since = bound
    ? (Math.atan2(across, along) - across) / n
    : (across - Math.asinh(across / (e || 1))) / n
  return {
    a,
    e,
    pe: a * (1 - e),
    ap: bound ? a * (1 + e) : Infinity,
    bound,
    since,
    toRadius,
    period: bound ? tau / n : Infinity,
  }
}
type Shape = ReturnType<typeof shape>

// Time until the path next falls to, or climbs past, a radius.
function crossing(c: Shape, radius: number, inbound: boolean) {
  if (inbound ? c.pe >= radius : c.ap <= radius) return Infinity
  const at = c.toRadius(radius)
  let wait = (inbound ? -at : at) - c.since
  // Rounding can land a ship on the boundary an instant late. It still has to
  // cross, so do not send it around for another lap.
  if (wait < 0) wait = wait > -past ? 0 : wait + c.period
  return wait >= 0 ? wait : Infinity
}

// The gap to a child's sphere cannot close faster than both speeds combined.
// Advancing by gap / speed therefore never jumps over a brief encounter. Only
// search while the ship is inside the shell that the child's sphere sweeps.
function encounter(f: OrbitalState, t: number, c: Shape, child: Body, horizon: number) {
  const inner = child.D - child.soi,
    outer = child.D + child.soi
  if (c.pe > outer || c.ap < inner) return Infinity
  const near = Math.max(c.pe, inner)
  const fastest = Math.sqrt(f.b.mu * (2 / near - 1 / c.a)) + child.D * child.rate
  const enter = c.toRadius(inner),
    leave = c.toRadius(outer)
  for (let lap = 0; ; lap++) {
    const base = lap ? lap * c.period - c.since : -c.since
    if (Number.isNaN(base)) return Infinity
    for (const [from, to] of [
      [base - leave, base - enter],
      [base + enter, base + leave],
      ...(c.bound ? [[base + c.period - leave, base + c.period - enter]] : []),
    ]) {
      if (to < 0) continue
      let wait = Math.max(0, from)
      if (wait > horizon) return Infinity
      while (wait <= to && wait <= horizon) {
        const p = conicAt(f, wait),
          q = position(child, t + wait)
        const x = p.x - q.x,
          y = p.y - q.y
        const gap = Math.hypot(x, y, p.z) - child.soi
        const closing = x * (p.vx - q.vx) + y * (p.vy - q.vy) + p.z * p.vz < 0
        if (gap < 1e-3 && closing) return wait
        wait += Math.max(gap / fastest, 1e-4)
      }
    }
    if (!c.bound || base + c.period > horizon) return Infinity
  }
}

// Highest altitude and speed reached during a coast, including any between its ends.
export function coastPeaks(f: OrbitalState, dt: number) {
  const c = shape(f)
  const end = conicAt(f, dt)
  const r0 = Math.hypot(f.x, f.y, f.z),
    r1 = Math.hypot(end.x, end.y, end.z)
  const passes = (at: number) => {
    const wait = at - c.since
    return (wait < 0 ? wait + c.period : wait) <= dt
  }
  const far = c.bound && passes(c.period / 2) ? c.ap : Math.max(r0, r1)
  const near = passes(0) ? c.pe : Math.min(r0, r1)
  return { end, alt: far - f.b.R, speed: Math.sqrt(f.b.mu * (2 / near - 1 / c.a)) }
}

// Guidance adds its burns, and the fleet adds warnings, to the crossings found here.
export interface CoastEvent {
  wait: number
  kind: 'air' | 'escape' | 'encounter' | 'burn' | 'warning' | 'none'
  body?: Body
}
// The first instant at which this conic stops describing the flight. A path
// already below the floor needs the integrator and returns zero.
export function nextCoastEvent(
  f: OrbitalState,
  t: number,
  horizon: number,
  floor = f.b.R + f.b.H,
): CoastEvent {
  const c = shape(f)
  let event: CoastEvent = { wait: horizon, kind: 'none' }
  const propose = (wait: number, kind: CoastEvent['kind'], body?: Body) => {
    if (wait < event.wait) event = { wait, kind, body }
  }
  if (floor && Math.hypot(f.x, f.y, f.z) <= floor) return { wait: 0, kind: 'air' }
  propose(crossing(c, floor, true), 'air')
  if (f.b.parent != null) propose(crossing(c, f.b.soi, false), 'escape')
  for (const child of f.b.children) propose(encounter(f, t, c, child, event.wait), 'encounter', child)
  return event
}

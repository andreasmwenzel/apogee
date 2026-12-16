import type { Body } from '../world/system.ts'
import type { Flight } from './sim.ts'
import { required } from '../required.ts'
import { measure, wrap, spendDeltaV, stats, step, clamp } from './sim.ts'
import { coast, period } from './maneuvers.ts'
import { canGuide } from './expedition.ts'

export function station(f: { b: Body; t?: number }, t = f.t ?? 0) {
  const radius = 1.22 * f.b.R,
    rate = Math.sqrt(f.b.mu / radius ** 3)
  const a = 0.81 + (t + (f.b.epoch ?? 0)) * rate,
    x = Math.sin(a) * radius,
    y = Math.cos(a) * radius
  return { x, y, vx: rate * y, vy: -rate * x, radius, rate, a }
}
export function canDock(f: Flight) {
  if (!canGuide(f) || f.b.id !== 2 || f.docked) return false
  const m = measure(f)
  return m.inclination < 0.002 && m.ap < 0.17 * f.b.R && stats(f.stages).dv > 250
}
// A prograde tangent transfer reaches its opposite apsis behind the
// station. Solve the departure epoch in true 3D flight time.
export function rendezvous(f: Flight) {
  const { radius } = station(f)
  const trial = (dt: number) => {
    const a = coast(f, dt),
      m = measure(a)
    const duration = Math.PI * Math.sqrt(((m.r + radius) / 2) ** 3 / f.b.mu)
    const target = station(f, f.t + dt + duration)
    return { dt, duration, error: wrap(m.angle + Math.PI - target.a + 70 / radius) }
  }
  let left = trial(0)
  const stride = period(f) / 12
  for (let i = 1; i < 500; i++) {
    let right = trial(stride * i)
    if (left.error <= 0 && right.error > 0) {
      for (let j = 0; j < 30; j++) {
        const mid = trial((left.dt + right.dt) / 2)
        if (mid.error < 0) left = mid
        else right = mid
      }
      return { depart: f.t + right.dt, arrival: f.t + right.dt + right.duration }
    }
    left = right
  }
}

function match(f: Flight, vx: number, vy: number, vz: number) {
  const dv = Math.hypot(vx - f.vx, vy - f.vy, vz - f.vz)
  if (dv > 0.000001 && !spendDeltaV(f, dv)) return false
  Object.assign(f, { vx, vy, vz })
  return true
}
export function range(f: Flight) {
  const p = station(f)
  return Math.hypot(f.x - p.x, f.y - p.y, f.z)
}
function abort(f: Flight) {
  delete f.guidance
  delete f.dock
  f.event = 'Rendezvous aborted · check fuel and orbit'
}
export function dockStep(f: Flight, dt: number) {
  if (f.dock?.depart == null || f.dock.arrival == null) return abort(f)
  const { depart, arrival } = f.dock
  if (f.guidance === 'Phasing' && f.t >= depart - 1e-7) {
    const m = measure(f),
      d = station(f).radius
    const v = Math.sqrt((2 * f.b.mu * d) / (m.r * (m.r + d)))
    if (!match(f, m.ex * v, m.ey * v, 0)) return abort(f)
    f.guidance = 'Intercept'
  }
  if (f.guidance === 'Intercept' && f.t >= arrival - 1e-7) {
    if (range(f) > 2500) return abort(f)
    f.guidance = 'Approach'
  }
  if (f.guidance === 'Approach') {
    const p = station(f),
      d = range(f)
    const x = p.x - f.x,
      y = p.y - f.y
    const closing = clamp((d - 14) * 0.23, 0.13, 12)
    const vx = p.rate * f.y + (x * closing) / d
    const vy = -p.rate * f.x + (y * closing) / d
    if (!match(f, vx, vy, (-f.z * closing) / d)) return abort(f)
    const m = measure(f)
    const east = x * m.ex + y * m.ey,
      north = x * m.nx + y * m.ny - f.z * m.nz
    f.pitch = Math.atan2(Math.hypot(east, north), x * m.ux + y * m.uy - f.z * m.uz)
    f.yaw = Math.atan2(north, east)
    f.rate = 0
    if (d < 14.05 && Math.hypot(f.vx - p.vx, f.vy - p.vy, f.vz) < 0.3) {
      f.docked = true
      f.stationFuel ??= 7000
      f.dock.offset = { x: f.x - p.x, y: f.y - p.y, z: f.z, a: p.a }
      f.event = 'Hard capture · Meridian station'
      f.phase = 'Docked'
      delete f.guidance
      return
    }
  }
  if (dt > 0) step(f, dt)
  if (f.b.id !== 2 || f.end) return abort(f)
  if (f.guidance) f.phase = f.guidance
}
export function dockedTick(f: Flight, dt = 1 / 60) {
  f.t += dt
  const p = station(f),
    o = required(f.dock?.offset),
    angle = p.a - o.a,
    c = Math.cos(angle),
    s = Math.sin(angle)
  f.x = p.x + c * o.x + s * o.y
  f.y = p.y + c * o.y - s * o.x
  f.z = o.z
  f.vx = p.rate * f.y
  f.vy = -p.rate * f.x
  f.vz = 0
}

import { advanceClock } from './clock.ts'
import type { Body } from '../world/system.ts'
import type { Flight } from './sim.ts'
import { required } from '../required.ts'
import { rendezvousPlans } from '../fleet/rendezvous.ts'
import { canPlan } from './maneuvers.ts'

export function station(f: { b: Body; t?: number }, t = f.t ?? 0) {
  const radius = 1.22 * f.b.R,
    rate = Math.sqrt(f.b.mu / radius ** 3)
  const a = 0.81 + (t + (f.b.epoch ?? 0)) * rate,
    x = Math.sin(a) * radius,
    y = Math.cos(a) * radius
  return { x, y, vx: rate * y, vy: -rate * x, radius, rate, a }
}
export function canDock(f: Flight) {
  return f.b.id === 2 && !f.capsule && !f.node && canPlan(f)
}

export function stationPlans(f: Flight) {
  if (!canDock(f)) return []
  return rendezvousPlans(f, { b: f.b, ...station(f), z: 0, vz: 0 }, 14)
}

export function range(f: Flight) {
  const p = station(f)
  return Math.hypot(f.x - p.x, f.y - p.y, f.z)
}

export function approach(f: Flight) {
  const p = station(f)
  const x = p.x - f.x,
    y = p.y - f.y,
    z = -f.z
  const vx = f.vx - p.vx,
    vy = f.vy - p.vy,
    vz = f.vz
  const distance = Math.hypot(x, y, z)
  return {
    x,
    y,
    z,
    vx,
    vy,
    vz,
    distance,
    speed: Math.hypot(vx, vy, vz),
    closing: (x * vx + y * vy + z * vz) / (distance || 1),
  }
}

// The port only latches at contact. No velocity matching or steering.
export function capture(f: Flight) {
  if (!f.dock || f.b.id !== 2 || f.docked || f.throttle) return false
  const { distance, speed, x, y, z } = approach(f)
  if (distance > 14.05 || speed >= 0.3) return false
  f.docked = true
  f.stationFuel ??= 7000
  f.dock.offset = { x: -x, y: -y, z: -z, a: station(f).a }
  f.event = 'Hard capture · Meridian station'
  f.phase = 'Docked'
  dockedTick(f, 0)
  return true
}

export function dockedTick(f: Flight, dt = 1 / 60) {
  advanceClock(f, dt)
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

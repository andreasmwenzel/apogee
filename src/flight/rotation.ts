import type { Body } from '../world/system.ts'
import type { Vector } from '../world/ephemeris.ts'
import type { Flight, Measurement, OrbitalState } from './sim.ts'
// Angular velocity is expressed in the inertial orbit frame. Positive spin
// carries the launch meridian east. Moons are tidally locked. Terra spins
// upright, so its equatorial launch site stays in the plane of the system.
export function spinOf(b: { id: number; parent: number | null; rate: number }) {
  const tilt = (([0, 7, 0, 25, 3, 62][b.id] ?? 0) * Math.PI) / 180
  const rate = b.parent ? b.rate : (2 * Math.PI) / (([500, 42, 12, 15, 9, 27][b.id] ?? 24) * 3600)
  return { tilt, spin: rate, wy: rate * Math.sin(tilt), wz: -rate * Math.cos(tilt) }
}
export function wind(f: Vector & { b: Body }) {
  const { wy, wz } = f.b
  return { x: wy * f.z - wz * f.y, y: wz * f.x, z: -wy * f.x }
}
export function relative(f: OrbitalState) {
  const w = wind(f)
  const x = f.vx - w.x,
    y = f.vy - w.y,
    z = f.vz - w.z
  return { x, y, z, v: Math.hypot(x, y, z) }
}
export function fixedPosition(f: Pick<Flight, 'b' | 'x' | 'y' | 'z' | 't'>) {
  return rotate(f.b, f, -((f.b.epoch ?? 0) + f.t))
}

// Applying a duration (e.g. advancing a parked vessel) never includes the epoch.
export function rotate(b: Body, { x, y, z }: Vector, dt: number) {
  const a = dt * b.spin
  const c = Math.cos(a),
    s = Math.sin(a),
    p = Math.sin(b.tilt),
    q = -Math.cos(b.tilt)
  const dot = (y * p + z * q) * (1 - c)
  return { x: c * x + s * (p * z - q * y), y: c * y + s * q * x + dot * p, z: c * z - s * p * x + dot * q }
}
export function rotateLanded(f: OrbitalState, dt: number) {
  const { x, y, z } = rotate(f.b, f, dt)
  Object.assign(f, { x, y, z })
  const w = wind(f)
  Object.assign(f, { vx: w.x, vy: w.y, vz: w.z })
}

export function surfaceMotion(f: Flight, m: Measurement) {
  const flow = relative(f)
  const vt = flow.x * m.ex + flow.y * m.ey
  const vn = flow.x * m.nx + flow.y * m.ny + flow.z * m.nz
  return { v: flow.v, vt, vn, horizontal: Math.hypot(vt, vn), vr: m.vr }
}

import type { Body } from './system.ts'
import { localVector } from './ephemeris.ts'
import type { Flight, Measurement } from '../flight/sim.ts'
import { fixedPosition, rotate } from '../flight/rotation.ts'

// Angles in the frame fixed to the launch meridian, +X east and +Z south.
// The radius of the sample does not change its position on the ground.
export const localScale = 0.347

export function groundPoint(f: Pick<Flight, 'b' | 't' | 'x' | 'y' | 'z'>) {
  const p = fixedPosition(f)
  const lon = Math.atan2(p.x, p.y)
  const lat = Math.atan2(p.z, Math.hypot(p.x, p.y))
  const radius = f.b.R * localScale
  return { lon, lat, x: lon * radius, z: lat * radius, stretch: Math.max(0.02, Math.cos(lat)) }
}

export function groundEast(b: Body, t: number, lon: number) {
  return rotate(b, { x: Math.cos(lon), y: -Math.sin(lon), z: 0 }, (b.epoch ?? 0) + t)
}

// Flight yaw is measured from inertial east. Parked ships keep their heading
// relative to the terrain, even as the local inertial frame changes.
export function groundTurn(f: Flight, m: Measurement) {
  const east = localVector(groundEast(f.b, f.t, groundPoint(f).lon), m)
  return Math.atan2(east.z, east.x)
}

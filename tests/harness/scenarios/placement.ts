import { measure, type Flight } from '../../../src/flight/sim.ts'
import { rotate } from '../../../src/flight/rotation.ts'
import type { Placement } from './run.ts'

export type Offset = readonly [east: number, up: number, north: number]

export function daylight(f: Flight, p: Pick<Flight, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>) {
  const v = rotate(f.b, { x: p.vx, y: p.vy, z: p.vz }, 7200)
  Object.assign(p, rotate(f.b, p, 7200), { vx: v.x, vy: v.y, vz: v.z })
}

// Metres and inertial metres per second before the common daylight rotation.
export function formation(altitude: number, [x, y, z]: Offset = [0, 0, 0], closing = 0): Placement {
  return (f) => {
    Object.assign(f, {
      x,
      y: f.b.R + altitude + y,
      z,
      vy: 0,
      vz: 0,
      pitch: Math.PI / 2,
      rcs: true,
      throttle: 0,
      thrust: 0,
      orbit: true,
      phase: 'In orbit',
    })
    f.vx = measure(f).circular + closing
    daylight(f, f)
  }
}

export function circularOrbit(altitude: number, east = 0, north = 0): Placement {
  return (f) => {
    const radius = f.b.R + altitude
    if (!(altitude > 0 && Math.hypot(east, north) < radius)) throw Error('Invalid circular orbit')
    const y = Math.sqrt(radius ** 2 - east ** 2 - north ** 2)
    const speed = Math.sqrt(f.b.mu / radius) / Math.hypot(east, y)
    Object.assign(f, {
      x: east,
      y,
      z: north,
      vx: speed * y,
      vy: -speed * east,
      vz: 0,
      pitch: Math.PI / 2,
      rcs: true,
      throttle: 0,
      thrust: 0,
      orbit: true,
      phase: 'In orbit',
    })
    daylight(f, f)
  }
}

export function descent(
  altitude: number,
  east: number,
  vertical: number,
  [x, y, z]: Offset = [0, 0, 0],
): Placement {
  return (f) => {
    Object.assign(f, {
      x,
      y: f.b.R + altitude + y,
      z,
      vx: east,
      vy: vertical,
      vz: 0,
      pitch: Math.atan2(east - f.b.spin * (f.b.R + altitude), vertical),
      rcs: true,
      throttle: 0,
      thrust: 0,
      orbit: false,
      phase: 'Descent',
    })
    daylight(f, f)
  }
}

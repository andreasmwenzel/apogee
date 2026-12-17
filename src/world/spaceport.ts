import type { Flight } from '../flight/sim.ts'
import { groundPoint } from './ground.ts'
import { complete } from '../vehicle/parts.ts'

// Flight and EVA use the same local coordinates, centred on the launch mount.

export const gantry = { x: -5.8, z: -4 }
export const tanks = [
  { x: -26, z: -10 },
  { x: -31, z: -10 },
  { x: -36, z: -10 },
]
export const hangar = { x: -31, z: 9 }
export const liftX = 4.15
export const apronRadius = 11
export const padVehicle = (f: Pick<Flight, 'config' | 'fieldTrip'>) => !!f.fieldTrip && complete(f.config)

export function portOffset(f: Flight) {
  if (f.b.id !== 2) return null
  if (f.fieldTrip) return { x: 0, z: 0 }
  const point = groundPoint(f)
  const x = -point.x * point.stretch,
    z = -point.z
  return Math.max(Math.abs(x), Math.abs(z)) <= 150 ? { x, z } : null
}

export function blocked(x: number, z: number, vehicle: boolean) {
  return (
    (vehicle && Math.hypot(x, z) < 3.6) ||
    (Math.abs(x - gantry.x) < 1.55 && Math.abs(z - gantry.z) < 1.55) ||
    tanks.some((p) => Math.hypot(x - p.x, z - p.z) < 2.5) ||
    (Math.abs(x - hangar.x) < 7.5 && Math.abs(z - hangar.z) < 5.5)
  )
}

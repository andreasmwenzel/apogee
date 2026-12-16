import type { Flight } from '../flight/sim.ts'
import { localScale } from './surface.ts'
import { fixedPosition } from '../flight/rotation.ts'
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
  // A recovered capsule can be well away from the launch meridian.
  const p = fixedPosition(f)
  const x = -Math.atan2(p.x, p.y) * f.b.R * localScale
  const z = -p.z * localScale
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

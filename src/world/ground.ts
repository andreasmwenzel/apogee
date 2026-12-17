import type { Flight } from '../flight/sim.ts'
import { fixedPosition } from '../flight/rotation.ts'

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

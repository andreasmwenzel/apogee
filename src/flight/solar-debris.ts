import { planets } from '../world/system.ts'
import { bareHullCapacity, bareHullLimit, directHeat, emission } from './thermal.ts'
import type { Released } from './separation.ts'

// In the stellar frame use the spherical average of unobstructed sunlight.
// There is no internal power or planetary heating on a detached part here.
const terraDistance = planets[2].d * 1000
export function solarStep(p: Released, dt: number) {
  const incoming = directHeat(terraDistance ** 2 / (p.x * p.x + p.y * p.y + p.z * p.z))
  const t = p.temperature ?? 285
  const loss = emission * t ** 3
  const scale = (4 * loss * dt) / bareHullCapacity
  const energy = (incoming - loss * t) * dt * (scale > 1e-6 ? -Math.expm1(-scale) / scale : 1)
  p.temperature = t + energy / bareHullCapacity
  if (p.temperature >= bareHullLimit) {
    p.hit = p.age
    p.force = 0
  }
}

import type { Flight } from '../flight/sim.ts'
export function fieldTarget(f: Flight) {
  if (!f.walk || !f.survey || !f.eva || f.b.id !== f.survey.site) return
  const collected = f.samples.includes(f.b.id)
  const { x, z } = collected ? { x: 2, z: 0 } : f.survey
  const distance = Math.hypot(x - f.walk.x, z - f.walk.z)
  return { x, z, distance, collected, near: distance <= 1.65 }
}

import type { Flight } from './sim.ts'
import { stats } from './propulsion.ts'

export function canDeployGear(f: Flight) {
  return !f.landed && !f.docked && !f.end && !f.capsule && !f.gearBroken && ![0, 4].includes(f.b.id)
}
export function canRelaunch(f: Flight) {
  if (!f.landed || f.eva || f.capsule || f.touchdown?.outcome === 'Tipped') return false
  const { thrust, mass } = stats(f.stages)
  return thrust > mass * f.b.gravity
}

import type { Companion } from '../cooperative/client.ts'
import { pads } from '../cooperative/pads.ts'
import { groundPoint, localScale } from '../world/ground.ts'
import { measure, type Flight } from '../flight/sim.ts'

// While one rocket is waiting on the ground, compare positions in the rotating
// launch-site frame. Two airborne vehicles use the inertial frame instead.
export function crewOffset(peer: Companion, own: Flight | null, pad: number) {
  const other = peer.at()
  if (own && !peer.pad) {
    const dx = other.x - own.x,
      dy = other.y - own.y,
      dz = other.z - own.z
    const m = measure(own)
    return {
      x: dx * m.ex + dy * m.ey,
      y: dx * m.ux + dy * m.uy + dz * m.uz,
      z: -dx * m.nx - dy * m.ny - dz * m.nz,
    }
  }
  const here = own ? groundPoint(own) : { x: pads[pad - 1].x, z: 0 }
  const there = peer.pad
    ? { x: pads[peer.pad - 1].x, z: 0 }
    : groundPoint({ ...other, t: other.t - (other.b.epoch ?? 0) })
  const bottom = own ? measure(own).alt : pads[pad - 1].y / localScale
  const top = peer.pad ? pads[peer.pad - 1].y / localScale : measure(other).alt
  return { x: (there.x - here.x) / localScale, y: top - bottom, z: (there.z - here.z) / localScale }
}

import { contactHull, freeFlight, releasedShape, sweep } from '../flight/contact.ts'
import type { Released } from '../flight/separation.ts'
import type { Flight } from '../flight/sim.ts'
import type { RoomDebris } from './debris.ts'
import type { Pilot } from './model.ts'

// Five simulated seconds give half a second of warning at 10×. Recheck
// every physics tick as gravity, spin and engine state change the paths.
const lookAhead = 5

function approach(a: Flight, b: Flight | Released, reach: number) {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z
  const dx = (b.vx - a.vx) * lookAhead,
    dy = (b.vy - a.vy) * lookAhead,
    dz = (b.vz - a.vz) * lookAhead
  // Distance to the closest point on the relative path. Only build the
  // fragment capsule if its enclosing sphere could reach the ship.
  const d2 = dx * dx + dy * dy + dz * dz
  if (!d2) return
  const t = Math.max(0, Math.min(1, -(x * dx + y * dy + z * dz) / d2))
  if ((x + t * dx) ** 2 + (y + t * dy) ** 2 + (z + t * dz) ** 2 > reach * reach) return
  return { start: { x, y, z }, travel: { x: dx, y: dy, z: dz } }
}

type Shape = ReturnType<typeof contactHull>
function closing(a: Shape, b: Shape, path: NonNullable<ReturnType<typeof approach>>) {
  const hit = sweep(a, b, path.start, path.travel)
  if (!hit) return false
  const n = hit.normal,
    v = path.travel
  return v.x * n.x + v.y * n.y + v.z * n.z < 0
}

export function encounter(pilots: Pilot[], debris?: RoomDebris) {
  const ships = pilots
    .filter((p) => freeFlight(p.f))
    .map(({ f, id }) => {
      const shape = contactHull(f)
      return { f, id, shape, reach: Math.max(shape.height, shape.height / 2 + shape.radius) }
    })
  for (const a of ships)
    for (const b of ships) {
      if (a.id >= b.id || a.f.b.id !== b.f.b.id) continue
      const path = approach(a.f, b.f, a.reach + b.reach)
      if (path && closing(a.shape, b.shape, path)) return 'P' + a.id + ' and P' + b.id + ' · collision course'
    }
  function check(owner: number, body: Flight['b'], pieces: Iterable<Released>, label: string) {
    for (const p of pieces) {
      if (p.hit != null) continue
      const size = Math.max(p.length / 2, p.radius)
      for (const a of ships) {
        if (owner === a.id || a.f.b.id !== body.id) continue
        const path = approach(a.f, p, a.reach + size)
        if (path && closing(a.shape, releasedShape(p, body), path))
          return 'P' + a.id + ' · ' + label + ' on collision course'
      }
    }
  }
  for (const { id, f } of pilots)
    if (f.released) {
      const risk = check(id, f.b, f.released, 'debris')
      if (risk) return risk
    }
  if (debris)
    for (const group of debris.obstacles()) {
      const risk = check(group.id, group.body, group.pieces, group.station ? 'station' : 'debris')
      if (risk) return risk
    }
  return ''
}

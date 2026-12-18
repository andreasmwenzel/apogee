import { contactHull, freeFlight, releasedShape, sweep } from './contact.ts'
import type { Released } from './separation.ts'
import type { Flight } from './sim.ts'
export interface Participant {
  id: number
  f: Flight
}
interface ObstacleGroup {
  id: number
  body: Flight['b']
  pieces: Iterable<Released>
  station: boolean
}

// Five simulated seconds give half a second of warning at 10×. Recheck
// every physics tick as gravity, spin and engine state change the paths.
export const lookAhead = 5

export function approach(a: Flight, b: Flight | Released, reach: number, duration = lookAhead) {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z
  const dx = (b.vx - a.vx) * duration,
    dy = (b.vy - a.vy) * duration,
    dz = (b.vz - a.vz) * duration
  // Distance to the closest point on the relative path. Only build the
  // fragment capsule if its enclosing sphere could reach the ship.
  const d2 = dx * dx + dy * dy + dz * dz

  const t = !d2 ? 0 : Math.max(0, Math.min(1, -(x * dx + y * dy + z * dz) / d2))
  if ((x + t * dx) ** 2 + (y + t * dy) ** 2 + (z + t * dz) ** 2 > reach * reach) return
  return { start: { x, y, z }, travel: { x: dx, y: dy, z: dz } }
}

// Enclose a firing motor even as fuel and mass fall during the coast.
// The caller adds the two bodies' gravity and the target hull reach.
export function pieceReach(p: Released, seconds: number) {
  return Math.max(p.length / 2, p.radius) + (seconds ** 2 * p.force) / Math.max(0.001, p.mass - p.fuel)
}

type Shape = ReturnType<typeof contactHull>
function closing(a: Shape, b: Shape, path: NonNullable<ReturnType<typeof approach>>) {
  const hit = sweep(a, b, path.start, path.travel)
  if (!hit) return false
  const n = hit.normal,
    v = path.travel
  return v.x * n.x + v.y * n.y + v.z * n.z < 0
}

export function collisionCourse(a: Flight, b: Flight, left = contactHull(a), right = contactHull(b)) {
  const path = approach(
    a,
    b,
    Math.max(left.height, left.height / 2 + left.radius) +
      Math.max(right.height, right.height / 2 + right.radius),
  )
  return !!path && closing(left, right, path)
}

// The two craft share a gravity field. At radii >= R, its acceleration
// difference is bounded by 2g/R times their distance. Bound that distance
// first with independent accelerations, then integrate the tighter bound.
function curvature(a: Flight, b: Flight, dt: number) {
  const travel = dt * Math.hypot(a.vx - b.vx, a.vy - b.vy, a.vz - b.vz)
  const gravity = a.b.gravity * dt ** 2
  const separation = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) + travel + gravity
  return gravity * Math.min(1, separation / a.b.R)
}

// The spheres overlap well before a near pass. Bound the motion of the
// upright reference and nose as the radial frame rotates over a coast.
export function sweptReach(f: Flight, other: Flight, range: number, dt: number) {
  const error = curvature(f, other, dt) + 1
  const path = approach(f, other, range + error, dt)
  if (!path || dt <= 1 / 60) return !!path
  const left = contactHull(f),
    right = contactHull(other)
  const speed =
    Math.max(Math.hypot(f.vx, f.vy, f.vz), Math.hypot(other.vx, other.vy, other.vz)) + f.b.gravity * dt
  // A coasting target can turn into the path before the next sample.
  const spin = Math.hypot(other.rate, other.yawRate ?? 0)
  const rotation = (2 * range * speed * dt) / f.b.R + (right.length / 2) * Math.min(2, spin * dt)
  return !!sweep({ ...left, radius: left.radius + error + rotation }, right, path.start, path.travel)
}

export function encounter(pilots: Participant[], obstacles?: Iterable<ObstacleGroup>) {
  const ships = pilots
    .filter((p) => freeFlight(p.f))
    .map(({ f, id }) => {
      const shape = contactHull(f)
      return { f, id, shape, reach: Math.max(shape.height, shape.height / 2 + shape.radius) }
    })
  for (const a of ships)
    for (const b of ships) {
      if (a.id >= b.id || a.f.b.id !== b.f.b.id) continue
      if (collisionCourse(a.f, b.f, a.shape, b.shape))
        return 'P' + a.id + ' and P' + b.id + ' · collision course'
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
  if (obstacles)
    for (const group of obstacles) {
      const risk = check(group.id, group.body, group.pieces, group.station ? 'station' : 'debris')
      if (risk) return risk
    }
  return ''
}

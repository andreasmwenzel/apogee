import { normalImpulse, restitution } from './impulse.ts'
import type { Vector } from '../world/ephemeris.ts'
import { localScale } from '../world/ground.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import { massProperties } from './mass.ts'
import { clamp, measure, noseDirection, type Flight } from './sim.ts'

const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z
const sub = (a: Vector, b: Vector) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const shift = (a: Vector, b: Vector, k: number) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k })
const velocity = (f: Flight) => ({ x: f.vx, y: f.vy, z: f.vz })
const radius = 1 / localScale

// The nearby renderer places the midpoint half a hull height above the
// reference position, then rotates about that midpoint. Ignore appendages.
function core(f: Flight) {
  const height = resolvedGeometry(f.hull ?? f.config, f.capsule ? 0 : f.stages.length).height / localScale
  const length = Math.max(0, height - 2 * radius)
  const m = measure(f),
    axis = noseDirection(f, m)
  const base = shift(
    { x: (m.ux * height) / 2, y: (m.uy * height) / 2, z: (m.uz * height) / 2 },
    axis,
    -length / 2,
  )
  return { axis, length, base, height }
}
type Core = ReturnType<typeof core>

// Shortest vector from segment A to B. Clamp the line solution to A,
// then recompute A's parameter if B's closest point lies on an end cap.
function gap(a: Core, b: Core, delta: Vector) {
  const d = shift(shift(delta, b.base, 1), a.base, -1)
  const c = dot(a.axis, b.axis),
    u = dot(a.axis, d),
    v = dot(b.axis, d)
  const det = 1 - c * c
  let s = det > 1e-12 ? clamp((u - c * v) / det, 0, a.length) : 0
  const t = clamp(c * s - v, 0, b.length)
  s = clamp(u + c * t, 0, a.length)
  return shift(shift(d, b.axis, t), a.axis, -s)
}

// Move to the earliest possible contact along the separating normal.
// Re-evaluate at each candidate time as the closest features can change.
function sweep(a: Core, b: Core, start: Vector, travel: Vector) {
  let time = 0
  for (let i = 0; i < 24 && time <= 1; i++) {
    const d = gap(a, b, shift(start, travel, time))
    const length = Math.sqrt(dot(d, d))
    const clearance = length - 2 * radius
    if (clearance <= 1e-7) {
      const fallback = Math.sqrt(dot(travel, travel))
      const normal =
        length > 1e-9
          ? { x: d.x / length, y: d.y / length, z: d.z / length }
          : fallback > 0
            ? { x: -travel.x / fallback, y: -travel.y / fallback, z: -travel.z / fallback }
            : { x: 1, y: 0, z: 0 }
      return { time, normal, overlap: Math.max(0, -clearance) }
    }
    const closing = -dot(d, travel) / length
    if (closing <= 0) return
    time += clearance / closing
  }
}

export function freeFlight(f: Flight) {
  return !f.end && !f.landing && !f.landed && !f.docked && !f.eva
}

export interface Sweep {
  id: number
  f: Flight
  start: Vector
}

function candidate(a: Sweep, b: Sweep, left: Core, right: Core) {
  if (a.f.b.id !== b.f.b.id) return
  const start = sub(b.start, a.start),
    travel = sub(sub(b.f, a.f), start)
  const reach = left.height + right.height + Math.sqrt(dot(travel, travel))
  if (dot(start, start) > reach * reach) return
  const hit = sweep(left, right, start, travel)
  if (!hit) return
  const closing = -dot(sub(velocity(b.f), velocity(a.f)), hit.normal)
  if (closing <= 0 && hit.overlap <= 1e-7) return
  return { ...hit, a, b, closing: Math.max(0, closing) }
}

// Both gravity steps already ran. Correct the remaining fraction of each
// trajectory after the earliest contact, then re-test for chained impacts.
export function resolveContacts(
  ships: Sweep[],
  dt: number,
  report: (a: number, b: number, speed: number) => void,
) {
  if (ships.length < 2) return
  ships.sort((a, b) => a.id - b.id)
  const cores = ships.map((s) => core(s.f))
  // Bound work for pathological piles of overlapping vehicles.
  for (let pass = 0; pass < ships.length * 2; pass++) {
    let first: ReturnType<typeof candidate>
    for (let i = 0; i < ships.length; i++)
      for (let j = i + 1; j < ships.length; j++) {
        const hit = candidate(ships[i], ships[j], cores[i], cores[j])
        if (hit && (!first || hit.time < first.time)) first = hit
      }
    if (!first) return
    const { a, b, normal, time, overlap, closing } = first
    for (const s of ships) s.start = shift(s.start, sub(s.f, s.start), time)
    dt *= 1 - time
    const ma = massProperties(a.f).mass,
      mb = massProperties(b.f).mass
    const inverse = 1 / ma + 1 / mb
    const impulse = normalImpulse(closing, inverse, restitution)
    const separation = overlap / inverse
    function apply(s: Sweep, weight: number) {
      const f = s.f
      s.start = shift(s.start, normal, separation * weight)
      const correction = separation + impulse * dt
      f.x += normal.x * correction * weight
      f.y += normal.y * correction * weight
      f.z += normal.z * correction * weight
      f.vx += normal.x * impulse * weight
      f.vy += normal.y * impulse * weight
      f.vz += normal.z * impulse * weight
    }
    apply(a, -1 / ma)
    apply(b, 1 / mb)
    report(a.id, b.id, closing)
  }
}

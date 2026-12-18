import type { Released, ReleasedGroup } from './separation.ts'
import { onRail, reachOf } from './debris-rails.ts'
import { strike } from './strike.ts'
import { partRadius } from './joints.ts'
import { inertialForce } from './rcs.ts'
import { normalImpulse, restitution as defaultBounce } from './impulse.ts'
import type { Vector } from '../world/ephemeris.ts'
import { localScale } from '../world/ground.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import { massProperties } from './mass.ts'
import { clamp, measure, noseDirection, type Flight } from './sim.ts'

const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z
const sub = (a: Vector, b: Vector) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const shift = (a: Vector, b: Vector, k: number) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k })
const velocity = (f: Flight) => ({ x: f.vx, y: f.vy, z: f.vz })

// The nearby renderer places the midpoint half a hull height above the
// reference position, then rotates about that midpoint. Ignore appendages.
export function contactHull(f: Flight) {
  const layout = resolvedGeometry(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  const radius = Math.max(...layout.rows.map((r) => partRadius(r.p))) / localScale
  const height = layout.height / localScale
  const length = Math.max(0, height - 2 * radius)
  const m = measure(f),
    axis = noseDirection(f, m)
  const base = shift(
    { x: (m.ux * height) / 2, y: (m.uy * height) / 2, z: (m.uz * height) / 2 },
    axis,
    -length / 2,
  )
  return {
    axis,
    length,
    base,
    height,
    radius,
    center: height + massProperties(f).y / localScale - (height - length) / 2,
  }
}
type Core = ReturnType<typeof contactHull>

// Shortest vector from segment A to B. Clamp the line solution to A,
// then recompute A's parameter if B's closest point lies on an end cap.
function gap(a: Core, b: Core, delta: Vector) {
  const d = shift(shift(delta, b.base, 1), a.base, -1)
  const c = dot(a.axis, b.axis),
    u = dot(a.axis, d),
    v = dot(b.axis, d)
  const det = 1 - c * c
  // Parallel side contact spans an interval. Apply its resultant at the
  // shared center of pressure instead of arbitrarily striking the engine at one end.
  const low = Math.max(0, Math.min(u, u + c * b.length)),
    high = Math.min(a.length, Math.max(u, u + c * b.length))
  let s =
    det > 1e-7
      ? clamp((u - c * v) / det, 0, a.length)
      : low <= high
        ? clamp((a.center + u + c * b.center) / 2, low, high)
        : clamp((low + high) / 2, 0, a.length)
  const t = clamp(c * s - v, 0, b.length)
  s = clamp(u + c * t, 0, a.length)
  return { d: shift(shift(d, b.axis, t), a.axis, -s), s, t }
}

// Move to the earliest possible contact along the separating normal.
// Re-evaluate at each candidate time as the closest features can change.
export function sweep(a: Core, b: Core, start: Vector, travel: Vector) {
  let time = 0
  for (let i = 0; i < 24 && time <= 1; i++) {
    const { d, s, t } = gap(a, b, shift(start, travel, time))
    const length = Math.sqrt(dot(d, d))
    const clearance = length - a.radius - b.radius
    if (clearance <= 1e-7) {
      const fallback = Math.sqrt(dot(travel, travel))
      const normal =
        length > 1e-9
          ? { x: d.x / length, y: d.y / length, z: d.z / length }
          : fallback > 0
            ? { x: -travel.x / fallback, y: -travel.y / fallback, z: -travel.z / fallback }
            : { x: 1, y: 0, z: 0 }
      return {
        time,
        normal,
        left: (a.height - a.length) / 2 + s,
        right: (b.height - b.length) / 2 + t,
        overlap: Math.max(0, -clearance),
      }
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
  if (a.f.end || b.f.end || a.f.b.id !== b.f.b.id) return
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

// A read-only probe lets a fleet leave all its parked saves untouched on
// a miss. On a hit restore the whole nearby group for chained impulses.
export function touching(a: Sweep, b: Sweep) {
  return !!candidate(a, b, contactHull(a.f), contactHull(b.f))
}

// Both gravity steps already ran. Correct the remaining fraction of each
// trajectory after the earliest contact, then re-test for chained impacts.
export function resolveContacts(
  ships: Sweep[],
  dt: number,
  report: (a: number, b: number, speed: number, release?: 'hit' | 'bounce', piece?: Released) => void,
  damage?: {
    focus?: number
    refresh: (id: number, f: Flight) => void
    owners?: { id: number; f: ReleasedGroup }[]
  },
) {
  if (!ships.length) return
  ships.sort((a, b) => a.id - b.id)
  if (damage) releasedContacts(damage.owners ?? ships, ships, dt, report, damage.refresh, damage.focus)
  if (ships.length < 2) return
  const cores = ships.map((s) => contactHull(s.f))
  // Bound work for pathological piles of overlapping vehicles.
  for (let pass = 0; pass < ships.length * 2; pass++) {
    let first: ReturnType<typeof candidate>
    for (let i = 0; i < ships.length; i++)
      for (let j = i + 1; j < ships.length; j++) {
        if (damage?.focus !== undefined && ships[i].id !== damage.focus && ships[j].id !== damage.focus)
          continue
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
    const left = lever(a.f, normal, first.left),
      right = lever(b.f, normal, first.right)
    const angular = damage ? left.inverse + right.inverse : 0
    const contactSpeed = damage ? Math.max(0, closing + left.speed - right.speed) : closing
    const restitution = a.f.impacts?.restitution ?? defaultBounce
    const impulse = normalImpulse(contactSpeed, inverse + angular, restitution)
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
    if (damage && impulse) {
      const loss = (impulse * contactSpeed * (1 - restitution)) / 2
      for (const [s, arm, sign, m] of [
        [a, left, -1, ma],
        [b, right, 1, mb],
      ] as const) {
        const f = s.f
        f.rate += sign * impulse * arm.pitch
        f.yawRate = (f.yawRate ?? 0) + sign * impulse * arm.yaw
        const previous = { x: f.x, y: f.y, z: f.z }
        if (
          strike(
            f,
            arm.at,
            sign * impulse * arm.axial,
            sign * impulse * arm.side,
            contactSpeed,
            loss / (inverse * m),
          )
        ) {
          // A shorter stack moves the reference point at both ends of the sweep.
          s.start = shift(s.start, sub(f, previous), 1)
          cores[ships.indexOf(s)] = contactHull(f)
          damage.refresh(s.id, f)
        }
      }
    }
    report(a.id, b.id, contactSpeed)
  }
}

// Project the impulse onto the local pitch and yaw axes. Hull dimensions
// are in scene units, while the sweep and translational velocity use metres.
function lever(f: Flight, n: Vector, along: number) {
  const m = measure(f),
    mass = massProperties(f)
  const at = along * localScale
  const h = (at - mass.length - mass.y) / localScale
  const x = dot(n, inertialForce(f, m, { x: 1, y: 0, z: 0 })),
    z = -dot(n, inertialForce(f, m, { x: 0, y: 0, z: 1 }))
  const pitch = (h * x * localScale ** 2) / mass.pitch,
    yaw = (h * z * localScale ** 2) / mass.yaw
  return {
    at,
    pitch,
    yaw,
    axial: dot(n, noseDirection(f, m)),
    side: Math.hypot(x, z),
    inverse: h * (x * pitch + z * yaw),
    speed: h * (x * f.rate + z * (f.yawRate ?? 0)),
  }
}

// A free stage has no pilot or controls. Sweep its centerline against the
// other live hulls, using the same normal convention as a ship pair.
export function releasedShape(p: Released, b: Flight['b']): Core {
  const axis = noseDirection({ ...p, b })
  const length = Math.max(0, p.length - 2 * p.radius)
  return {
    axis,
    length,
    height: p.length,
    radius: p.radius,
    center: length / 2,
    base: { x: (-axis.x * length) / 2, y: (-axis.y * length) / 2, z: (-axis.z * length) / 2 },
  }
}

function releasedContacts(
  owners: { id: number; f: ReleasedGroup }[],
  ships: Sweep[],
  dt: number,
  report: (a: number, b: number, speed: number, release?: 'hit' | 'bounce', piece?: Released) => void,
  refresh: (id: number, f: Flight) => void,
  focus?: number,
) {
  if (!owners.some((owner) => owner.f.released?.length)) return
  const targets: { ship: Sweep; reach: number; hull?: Core }[] = ships.map((ship) => ({
    ship,
    reach: reachOf(ship.f),
  }))
  for (const owner of owners)
    for (const p of owner.f.released ?? []) {
      if (p.hit != null || !p.age || onRail(p)) continue
      const radius = Math.max(p.length / 2, p.radius)
      const x = p.x - p.vx * dt,
        y = p.y - p.vy * dt,
        z = p.z - p.vz * dt
      let shape: Core | undefined
      let first
      for (const candidate of targets) {
        const target = candidate.ship
        if (focus != null && owner.id !== focus && target.id !== focus) continue
        if (target.id === owner.id || target.f.end || target.f.b.id !== owner.f.b.id) continue
        // Reject only if both ends of the relative sweep lie beyond the
        // same face. A fast crossing can start and finish outside the box.
        const reach = radius + candidate.reach
        if (
          outside(target.start.x - x, target.f.x - p.x, reach) ||
          outside(target.start.y - y, target.f.y - p.y, reach) ||
          outside(target.start.z - z, target.f.z - p.z, reach)
        )
          continue
        // Reuse the oriented capsule until a strike moves or changes the hull.
        // Its axis-aligned bounds are much tighter than the reach of a tall ship.
        const hull = (candidate.hull ??= contactHull(target.f))
        if (
          clearAxis(hull, 'x', target.start.x - x, target.f.x - p.x, radius) ||
          clearAxis(hull, 'y', target.start.y - y, target.f.y - p.y, radius) ||
          clearAxis(hull, 'z', target.start.z - z, target.f.z - p.z, radius)
        )
          continue
        shape ??= releasedShape(p, owner.f.b)
        const delta = sub(target.start, { x, y, z })
        const travel = sub(sub(target.f, p), delta)
        const hit = sweep(shape, hull, delta, travel)
        if (hit && (!first || hit.time < first.time)) first = { ...hit, target, candidate }
      }
      if (!first || !shape) continue
      const { axis } = shape
      const { target, normal, time, left, right } = first
      delete first.candidate.hull
      const f = target.f,
        m = massProperties(f).mass
      const arm = lever(f, normal, right)
      const axial = dot(axis, normal)
      const leverLength = left - p.length / 2
      const inertia = (p.mass * (p.length ** 2 + 3 * p.radius ** 2)) / 12
      const inverse =
        1 / p.mass + 1 / m + arm.inverse + (leverLength ** 2 * Math.max(0, 1 - axial ** 2)) / inertia
      const pose = measure({ ...p, b: f.b })
      const rightward = dot(normal, inertialForce(p, pose, { x: 1, y: 0, z: 0 }))
      const northward = -dot(normal, inertialForce(p, pose, { x: 0, y: 0, z: 1 }))
      const spin = leverLength * (rightward * p.rate + northward * p.yawRate)
      const closing = dot(sub({ x: p.vx, y: p.vy, z: p.vz }, velocity(f)), normal) + spin - arm.speed
      if (closing <= 0) continue
      const restitution = f.impacts?.restitution ?? defaultBounce
      const j = normalImpulse(closing, inverse, restitution)
      const remaining = dt * (1 - time)
      const dv = j / m
      f.vx += normal.x * dv
      f.vy += normal.y * dv
      f.vz += normal.z * dv
      f.x += normal.x * dv * remaining
      f.y += normal.y * dv * remaining
      f.z += normal.z * dv * remaining
      f.rate += j * arm.pitch
      f.yawRate = (f.yawRate ?? 0) + j * arm.yaw
      p.rate -= (j * leverLength * rightward) / inertia
      p.yawRate -= (j * leverLength * northward) / inertia
      p.vx -= (normal.x * j) / p.mass
      p.vy -= (normal.y * j) / p.mass
      p.vz -= (normal.z * j) / p.mass
      p.x -= ((normal.x * j) / p.mass) * remaining
      p.y -= ((normal.y * j) / p.mass) * remaining
      p.z -= ((normal.z * j) / p.mass) * remaining
      if (j / p.mass > p.impact) {
        p.hit = p.age
        p.force = 0
        p.x += axis.x * leverLength
        p.y += axis.y * leverLength
        p.z += axis.z * leverLength
      }
      const old = { x: f.x, y: f.y, z: f.z }
      if (
        strike(
          f,
          arm.at,
          j * arm.axial,
          j * arm.side,
          closing,
          (j * closing * (1 - restitution) * p.mass) / (2 * (m + p.mass)),
        )
      ) {
        target.start = shift(target.start, sub(f, old), 1)
        first.candidate.reach = reachOf(f)
        refresh(target.id, f)
      }
      report(owner.id, target.id, closing, p.hit != null ? 'hit' : 'bounce', p)
    }
}

function outside(a: number, b: number, reach: number) {
  return (a > reach && b > reach) || (a < -reach && b < -reach)
}

// Separation is target minus piece. Shift to the capsule midpoint and
// expand the half-extent by both radii, retaining the sweep tolerance.
function clearAxis(hull: Core, axis: 'x' | 'y' | 'z', start: number, end: number, radius: number) {
  const half = (hull.axis[axis] * hull.length) / 2
  const center = hull.base[axis] + half
  return outside(start + center, end + center, Math.abs(half) + hull.radius + radius + 1e-7)
}

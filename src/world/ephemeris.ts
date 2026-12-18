import type { Body } from '../world/system.ts'
import type { Measurement } from '../flight/sim.ts'
// Right handed, +Y through the port at launch. The ecliptic north pole is -Z.
// Distances are metres, time is seconds from ignition.
import { clamp, position, tau } from '../flight/orbital-math.ts'
import { fixedPosition, rotate } from '../flight/rotation.ts'

export interface Vector {
  x: number
  y: number
  z: number
}
export const terraFlux = 1360
export const epochs = { dawn: -0.8, noon: Math.PI - 5.3, dusk: Math.PI / 2 + 0.2 - 5.3, night: 0 }
// Seconds from the session epoch: mission time in flight, else the system clock.
export const mapTime = (s: { f?: { t: number } | null; groundTime?: number }) => s.f?.t ?? s.groundTime ?? 0

export function positions(bodies: Body[], t: number) {
  const points = [{ x: 0, y: 0, z: 0 }]
  for (const b of bodies.slice(1)) {
    if (b.parent == null) continue
    const p = points[b.parent],
      v = position(b, t)
    points.push({ x: p.x + v.x, y: p.y + v.y, z: 0 })
  }
  return points
}
export function direction(from: Vector, to: Vector) {
  const x = to.x - from.x,
    y = to.y - from.y,
    z = to.z - from.z
  const distance = Math.hypot(x, y, z) || 1
  return { x: x / distance, y: y / distance, z: z / distance, distance }
}
export const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z
export function localVector(d: Vector, m: Measurement | null | undefined) {
  if (!m) return d
  return {
    x: m.ex * d.x + m.ey * d.y,
    y: m.ux * d.x + m.uy * d.y + m.uz * d.z,
    z: -m.nx * d.x - m.ny * d.y - m.nz * d.z,
  }
}
// Angular overlap of two apparent discs. Use atan2 of cross and dot
// rather than acos alone to resolve nearly concentric bodies.
export function obscuration(r: number, R: number, d: number) {
  if (d >= r + R) return 0
  if (d <= Math.abs(R - r)) return Math.min(1, (R / r) ** 2)
  const a = Math.acos(clamp((d * d + r * r - R * R) / (2 * d * r), -1, 1))
  const b = Math.acos(clamp((d * d + R * R - r * r) / (2 * d * R), -1, 1))
  return clamp((a * r * r + b * R * R - d * r * Math.sin(a)) / (Math.PI * r * r))
}
// Candidate shadow cone on a globe. Work in radii of the illuminated body
// to keep fragment coordinates precise. Rank overlaps by apparent area.
export function shadowCaster(
  bodies: Body[],
  b: Body,
  points: Vector[],
  sun: Vector & { distance: number; radius: number },
) {
  let best = 0,
    shadow
  for (const other of bodies.slice(1)) {
    if (other === b) continue
    const d = direction(points[b.id], points[other.id])
    const along = dot(d, sun) * d.distance
    if (along <= 0 || along >= sun.distance) continue
    const spread = along * Math.tan(sun.radius)
    const limit = b.R + other.R + spread
    if (d.distance * d.distance - along * along > limit * limit) continue
    const area = (other.R / d.distance) ** 2
    if (area > best) {
      best = area
      const k = d.distance / b.R
      shadow = { x: d.x * k, y: d.y * k, z: d.z * k, r: other.R / b.R }
    }
  }
  return shadow
}
export function sunlight(
  bodies: Body[],
  b: Body,
  t: number,
  offset?: Vector | null,
  points = positions(bodies, t),
) {
  const origin = points[b.id]
  const observer = offset ? { x: origin.x + offset.x, y: origin.y + offset.y, z: offset.z } : origin
  const sun = direction(observer, points[0])
  const sine = clamp(bodies[0].R / sun.distance)
  const radius = Math.asin(sine)
  let blocked = 0,
    occluder = null
  for (let i = 1; i < bodies.length; i++) {
    const other = bodies[i]
    if (!offset && other === b) continue
    const p = points[other.id]
    const x = p.x - observer.x,
      y = p.y - observer.y,
      z = p.z - observer.z
    const distance2 = x * x + y * y + z * z
    if (distance2 >= sun.distance * sun.distance) continue
    // A disjoint disc cannot shade the craft. Bound the perpendicular
    // distance to the solar ray by R + distance * sin(solar radius).
    // Use the cross product to retain precision at grazing incidence.
    const reach = other.R + Math.sqrt(distance2) * sine
    const cx = sun.y * z - sun.z * y,
      cy = sun.z * x - sun.x * z,
      cz = sun.x * y - sun.y * x
    if (cx * cx + cy * cy + cz * cz > reach * reach) continue
    const separation = Math.atan2(Math.hypot(cx, cy, cz), sun.x * x + sun.y * y + sun.z * z)
    const size = Math.asin(clamp(other.R / (Math.sqrt(distance2) || 1)))
    const amount = obscuration(radius, size, separation)
    if (amount > blocked) {
      blocked = amount
      occluder = other
    }
    if (blocked >= 1) break
  }
  return {
    ...sun,
    radius,
    visibility: 1 - blocked,
    occluder,
    flux: (bodies[2].D / sun.distance) ** 2 * (1 - blocked),
  }
}
// The tilted, planet-fixed basis uses +Y through the equatorial prime meridian.
export function geographic(b: Body, t: number, v: Vector) {
  const p = fixedPosition({ b, t, x: v.x, y: v.y, z: v.z })
  const c = Math.cos(b.tilt),
    s = Math.sin(b.tilt)
  return { x: p.x, y: p.y * c + p.z * s, z: -p.y * s + p.z * c }
}
export function coordinates(b: Body, t: number, v: Vector) {
  const p = geographic(b, t, v)
  return { longitude: Math.atan2(p.x, p.y), latitude: Math.atan2(-p.z, Math.hypot(p.x, p.y)) }
}
export function launchSite(b: Body, t: number) {
  return rotate(b, { x: 0, y: b.R, z: 0 }, (b.epoch ?? 0) + t)
}
export function spinPeriod(b: Body) {
  return tau / b.spin
}

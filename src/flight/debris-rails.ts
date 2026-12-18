import { partRadius } from './joints.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import { localScale, terrainCeiling } from '../world/surface.ts'
import type { Body } from '../world/system.ts'
import { coast } from './kepler.ts'
import { rotateBody } from './rcs.ts'
import type { Released } from './separation.ts'
import { measure, type Flight, type OrbitalState } from './sim.ts'

// A result for this sweep only. Each step recomputes eligibility from the
// physical state, including the first step after restoring a checkpoint.
const coasting = new WeakSet<Released>()
export const onRail = (p: Released) => coasting.has(p)

export type RailTarget = OrbitalState & { reach: number }

export function reachOf(f: Flight) {
  const layout = resolvedGeometry(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  // Short, wide hulls reduce to a sphere centred halfway up the hull.
  let reach = layout.height
  for (const row of layout.rows) reach = Math.max(reach, layout.height / 2 + partRadius(row.p))
  return reach / localScale
}

export function railTarget(f: Flight): RailTarget {
  const { b, x, y, z, vx, vy, vz } = f
  return { b, x, y, z, vx, vy, vz, reach: reachOf(f) }
}

function floorRadius(p: Released, b: Body) {
  return b.R + Math.max(b.H, terrainCeiling) + 1000 + p.length / 2 + p.radius
}

export function canRail(p: Released, b: Body, dt: number, players: readonly RailTarget[]) {
  if (p.force || p.hit != null) return false
  const floor = floorRadius(p, b)
  const r = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
  if (r <= floor) return false
  // Until reaching the floor, gravity cannot exceed surface gravity.
  // Use periapsis for long coasts that can cover the whole clearance.
  const gravity = b.gravity * dt * dt
  const clearance = r - floor - gravity / 2
  if (clearance <= 0 || clearance * clearance <= dt * dt * (p.vx * p.vx + p.vy * p.vy + p.vz * p.vz)) {
    if (measure({ ...p, b }).pe + b.R <= floor) return false
  }
  return clearOfPilots(p, b, dt, players)
}

export function clearOfPilots(p: Released, b: Body, dt: number, players: readonly RailTarget[]) {
  const size = p.length / 2 + p.radius,
    gravity = b.gravity * dt * dt
  // A ship may already have stepped. Expand the box on each axis by
  // both distances travelled so a fast approach wakes before contact.
  const buffer = 50 + size + gravity
  for (const f of players) {
    if (f.b.id !== b.id) continue
    const reach = buffer + f.reach
    if (
      Math.abs(p.x - f.x) <= reach + dt * (Math.abs(p.vx) + Math.abs(f.vx)) &&
      Math.abs(p.y - f.y) <= reach + dt * (Math.abs(p.vy) + Math.abs(f.vy)) &&
      Math.abs(p.z - f.z) <= reach + dt * (Math.abs(p.vz) + Math.abs(f.vz))
    )
      return false
  }
  return true
}

// Velocity Verlet uses gravity at both ends of the tick. Keep intermediate
// positions local so the terrain solver can retry from the original pose.
export function vacuumStep(p: Released, b: Body, dt: number) {
  const floor = floorRadius(p, b)
  const r2 = p.x * p.x + p.y * p.y + p.z * p.z
  if (r2 <= floor * floor) return false
  const half = (b.mu * dt) / 2
  const k = half / (r2 * Math.sqrt(r2))
  const vx = p.vx - k * p.x,
    vy = p.vy - k * p.y,
    vz = p.vz - k * p.z
  const x = p.x + dt * vx,
    y = p.y + dt * vy,
    z = p.z + dt * vz
  const end = x * x + y * y + z * z
  if (end <= floor * floor) return false
  const tail = half / (end * Math.sqrt(end))
  p.x = x
  p.y = y
  p.z = z
  p.vx = vx - tail * x
  p.vy = vy - tail * y
  p.vz = vz - tail * z
  return true
}

function driftOrbit(p: Released, b: Body, dt: number) {
  const state = { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, b }
  if (!coast(state, { r: Math.hypot(p.x, p.y, p.z), v: Math.hypot(p.vx, p.vy, p.vz) }, dt)) return false
  p.x = state.x
  p.y = state.y
  p.z = state.z
  p.vx = state.vx
  p.vy = state.vy
  p.vz = state.vz
  return true
}

export function advanceRail(p: Released, b: Body, dt: number, players: readonly RailTarget[]) {
  const moved = canRail(p, b, dt, players) && (dt <= 1 / 60 ? vacuumStep(p, b, dt) : driftOrbit(p, b, dt))
  if (!moved) {
    coasting.delete(p)
    return false
  }
  rotateBody(p, dt)
  p.age += dt
  coasting.add(p)
  return true
}

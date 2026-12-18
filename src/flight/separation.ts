import { solarStep } from './solar-debris.ts'
import { bareHullCapacity, bareHullLimit, emission, stagnationFlux } from './thermal.ts'
import { coast } from './kepler.ts'
import type { StackNode } from '../vehicle/parts.ts'
import { friction } from './landing.ts'
import { impactDefaults } from './impact-settings.ts'
import { partOf, radial, radialBody, parallel } from '../vehicle/assembly.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import { advanceRail, railTarget, vacuumStep } from './debris-rails.ts'
import { localScale, terrainAt } from '../world/surface.ts'
import { inertialForce, rotateBody } from './rcs.ts'
import { efficiency, stageMass } from './propulsion.ts'
import { relative, rotateLanded, rotate } from './rotation.ts'
import { measure, noseDirection, G0, type Flight, type FlightExperiment } from './sim.ts'

// Center position and velocity in the primary frame, in metres. The model
// anchor stays in assembly units so both renderers use the same cut.
export interface Released {
  serial?: number
  debug?: boolean
  nodes?: StackNode[]
  rank: number
  side?: number
  anchor: { x: number; y: number; z: number }
  length: number
  radius: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  pitch: number
  yaw: number
  bank: number
  rate: number
  yawRate: number
  rollRate: number
  mass: number
  fuel: number
  force: number
  isp: number
  seaIsp?: number
  impact: number
  age: number
  temperature?: number
  hit?: number
  groundHit?: boolean
}
// The flight anchor sits half a hull height radially below the pivot.
// Shortening the stack also moves the pivot along the pitched body axis.
export function retainNose(f: Flight, before: number, after: number) {
  const m = measure(f),
    axis = noseDirection(f, m)
  const shift = (before - after) / (2 * localScale)
  f.x += shift * (m.ux + axis.x)
  f.y += shift * (m.uy + axis.y)
  f.z += shift * (m.uz + axis.z)
  return { m, axis }
}

export function release(f: Flight) {
  const stage = f.stages[0],
    rank = f.stages.length
  const layout = resolvedGeometry(f.hull ?? f.config, rank)
  const m = measure(f)
  function spawn(
    x: number,
    y: number,
    z: number,
    length: number,
    radius: number,
    impact: number,
    side?: number,
    lit = false,
  ) {
    const copies = stage.copies ?? 1
    const along = y - layout.height / 2
    const pos = inertialForce(f, m, { x, y: along, z })
    const base = layout.height / 2
    // The separator pushes opposing copies apart at equal speeds.
    const speed = f.impacts?.kick ?? impactDefaults.kick
    const kick = side == null ? 0 : speed * localScale
    const v = inertialForce(f, m, {
      x: f.rate * along + (f.rollRate ?? 0) * z + kick * Math.sin(side ?? 0),
      y: -f.rate * x + (f.yawRate ?? 0) * z,
      z: -(f.yawRate ?? 0) * along - (f.rollRate ?? 0) * x + kick * Math.cos(side ?? 0),
    })
    const body: Released = {
      rank,
      side,
      impact,
      anchor: { x, y, z },
      length: length / localScale,
      radius: radius / localScale,
      x: f.x + (base * m.ux + pos.x) / localScale,
      y: f.y + (base * m.uy + pos.y) / localScale,
      z: f.z + (base * m.uz + pos.z) / localScale,
      vx: f.vx + v.x / localScale,
      vy: f.vy + v.y / localScale,
      vz: f.vz + v.z / localScale,
      pitch: f.pitch,
      yaw: f.yaw,
      bank: f.bank,
      rate: f.rate,
      yawRate: f.yawRate ?? 0,
      rollRate: f.rollRate ?? 0,
      mass: (stageMass(stage) - (rank === 1 ? f.podMass : 0)) / copies,
      fuel: stage.fuel / copies,
      force: lit ? (stage.force * f.throttle) / copies : 0,
      isp: stage.isp,
      seaIsp: stage.seaIsp,
      age: 0,
    }
    f.released ??= []
    f.released.push(body)
    if (kick && copies === 1) {
      const ratio = body.mass / f.stages.slice(1).reduce((sum, s) => sum + stageMass(s), 0)
      const recoil = inertialForce(f, m, {
        x: speed * Math.sin(side ?? 0),
        y: 0,
        z: speed * Math.cos(side ?? 0),
      })
      f.vx -= recoil.x * ratio
      f.vy -= recoil.y * ratio
      f.vz -= recoil.z * ratio
    }
  }
  if (parallel(stage)) {
    for (const row of layout.rows) {
      const mount = row.n.sides.find(radial)
      if (!mount || row.p.slot !== 'tank') continue
      const r = radialBody(row.p, row.base, mount)
      const length = r.length + (mount.slot === 'boost' ? 3.26 : 1.56)
      for (let i = 0; i < mount.copies; i++) {
        const side = mount.angle + (i * 2 * Math.PI) / mount.copies
        spawn(
          r.distance * Math.sin(side),
          r.bottom + length / 2,
          r.distance * Math.cos(side),
          length,
          r.radius,
          partOf(mount).impact,
          side,
          mount.slot === 'boost' && !!f.thrust && !stage.waiting && stage.fuel > 0,
        )
      }
    }
  } else {
    const rows = layout.rows.filter((r) => r.rank === rank)
    if (!rows.length) return
    const length = rows[0].top
    spawn(0, length / 2, 0, length, Math.max(...rows.map((r) => r.p.diameter / 2)), rows[0].p.impact)
    retainNose(f, layout.height, resolvedGeometry(f.hull ?? f.config, rank - 1).height)
  }
}

// The terminal camera still needs a moving reference while debris is in flight.
export function advanceWreckOrigin(f: Flight, dt: number) {
  if (f.wreck?.ground) rotateLanded(f, dt)
  else coast(f, measure(f), dt)
}

export function advanceReleased(f: Flight, dt: number, start = f.t - dt, experiment?: FlightExperiment) {
  if (!f.released) return
  advanceGroup(
    f,
    dt,
    start,
    experiment?.observers ? experiment : { ...experiment, observers: [railTarget(f)] },
  )
}

export type ReleasedGroup = Pick<Flight, 'b' | 'released' | 't' | 'impacts'>

export function advanceGroup(f: ReleasedGroup, dt: number, start: number, experiment?: FlightExperiment) {
  if (!f.released) return
  const b = f.b,
    settings = f.impacts ?? impactDefaults
  const observers = experiment?.observers ?? []
  f.released = f.released.filter((p) => {
    const solar = !b.id && !experiment?.noExternalHeat
    if (advanceRail(p, b, dt, observers)) {
      if (solar) solarStep(p, dt)
      return true
    }
    if (experiment?.forecasts?.advance(p, b, dt, observers, settings.drag, !!experiment.noEntryHeat))
      return true
    const steps = Math.max(1, Math.ceil(dt * 60 - 1e-8))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      p.age += h
      if (p.hit != null) {
        if (p.age - p.hit >= 2) return false
        if (p.groundHit) Object.assign(p, rotate(b, p, h))
        else {
          p.x += p.vx * h
          p.y += p.vy * h
          p.z += p.vz * h
        }
        continue
      }
      if (!p.force && vacuumStep(p, b, h)) {
        rotateBody(p, h)
        if (solar) solarStep(p, h)
        continue
      }
      freeStep(p, b, h, settings.drag, !!experiment?.noEntryHeat)
      if (solar) solarStep(p, h)
      if (p.hit != null) continue
      const next = measure({ ...p, b })
      const foot = (Math.abs(Math.cos(p.pitch)) * p.length) / 2 + Math.abs(Math.sin(p.pitch)) * p.radius
      const depth = terrainAt(b, next, start + (i + 1) * h) + foot - next.alt
      if (depth < 0) continue
      p.x += depth * next.ux
      p.y += depth * next.uy
      p.z += depth * next.uz
      const normal = Math.max(0, -next.vr)
      if (normal > p.impact) {
        p.hit = p.age
        p.groundHit = true
        p.force = 0
        p.vx = p.vy = p.vz = 0
        continue
      }
      if (!p.force && p.age > settings.lifetime && relative({ ...p, b }).v <= 0.5) return false
      // Resolve against a local tangent plane moving with the surface.
      // Limit sliding friction to the normal impulse and suppress micro-bounces.
      const rebound = normal * (normal > 0.5 ? settings.restitution : 0)
      const normalChange = normal + rebound
      const slip = relative({ ...p, b })
      const x = slip.x + normal * next.ux,
        y = slip.y + normal * next.uy,
        z = slip.z + normal * next.uz
      const brake = Math.min(1, (friction[b.surface] * normalChange) / Math.max(1e-9, Math.hypot(x, y, z)))
      p.vx += normalChange * next.ux - brake * x
      p.vy += normalChange * next.uy - brake * y
      p.vz += normalChange * next.uz - brake * z
      p.rate *= 1 - brake
      p.yawRate *= 1 - brake
      p.rollRate *= 1 - brake
    }
    return p.hit == null || p.age - p.hit < 2
  })
  if (!f.released.length) delete f.released
}

// One unconstrained step, shared by the local solver and atmospheric predictor.
export function freeStep(p: Released, b: Flight['b'], h: number, dragScale: number, noEntryHeat: boolean) {
  const state = { ...p, b },
    m = measure(state),
    axis = noseDirection(state, m)
  const rho = b.H && m.alt < b.H ? b.rho * Math.exp((-8 * Math.max(0, m.alt)) / b.H) : 0
  const flow = relative(state)
  const along = flow.x * axis.x + flow.y * axis.y + flow.z * axis.z
  const side = Math.sqrt(Math.max(0, flow.v ** 2 - along ** 2))
  // Collision envelopes are enlarged to world scale at release. Restore
  // catalogue metres on both axes before computing aerodynamic area.
  const radius = p.radius * localScale
  const length = p.length * localScale
  const areaSpeed = Math.PI * radius ** 2 * Math.abs(along) + 2 * radius * length * side
  const drag = Math.min(1, (0.5 * rho * areaSpeed * dragScale * h) / p.mass)
  const burn = p.force && p.isp ? Math.min(p.fuel, (p.force * h) / (G0 * p.isp)) : 0
  const dv = burn ? G0 * p.isp * efficiency(p, rho) * Math.log(p.mass / (p.mass - burn)) : 0
  p.mass -= burn
  p.fuel -= burn
  if (!p.fuel) p.force = 0
  const dx = dv * axis.x - drag * flow.x - h * m.g * m.ux
  const dy = dv * axis.y - drag * flow.y - h * m.g * m.uy
  const dz = dv * axis.z - drag * flow.z - h * m.g * m.uz
  p.x += h * (p.vx + dx / 2)
  p.y += h * (p.vy + dy / 2)
  p.z += h * (p.vz + dz / 2)
  p.vx += dx
  p.vy += dy
  p.vz += dz
  rotateBody(p, h)
  if (rho && !noEntryHeat) {
    // Exposed skin exchanges heat with the air. No shield or powered cooling.
    const skin = p.temperature ?? 285
    const net = stagnationFlux(rho, flow.v) - emission * (skin ** 4 - 285 ** 4)
    p.temperature = skin + (net * h) / bareHullCapacity
    if (p.temperature >= bareHullLimit) {
      p.hit = p.age
      p.force = 0
      return
    }
  }
}

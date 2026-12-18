import type { Design } from '../vehicle/parts.ts'
import type { Stage } from '../vehicle/assembly.ts'
import type { Flight, Measurement, Translation } from './sim.ts'
import {
  fuelPump,
  geometry,
  accessoryPosition,
  radialBody,
  partOf,
  radial,
  separatorOf,
} from '../vehicle/assembly.ts'
import { parts } from '../vehicle/catalog.ts'
import { G0, clamp, wrap } from './orbital-math.ts'
import { efficiency } from './propulsion.ts'

export function rcsSupply(stages: Stage[]) {
  let fuel = 0,
    capacity = 0
  for (const s of stages)
    for (const b of s.rcs ?? []) {
      fuel += b.fuel
      const p = parts.utility[b.index]
      if (p.shape === 'rcs') capacity += p.capacity
    }
  return { fuel, capacity }
}

// Positions are measured from the nose in the same body frame as the assembly.
// The centroid and diagonal moments change with fuel, even between separations.
const layouts = new WeakMap<Design, ReturnType<typeof geometry> & { count: number }>()
export function massProperties(f: Flight) {
  const count = f.capsule ? 0 : f.stages.length
  const config = f.hull ?? f.config
  let layout = layouts.get(config)
  if (layout?.count !== count) {
    layout = { ...geometry(config, count), count }
    layouts.set(config, layout)
  }
  let mass = 0,
    x = 0,
    y = 0,
    z = 0,
    pitch = 0,
    yaw = 0,
    roll = 0
  // Uniform cylinders plus the parallel-axis terms about the nose.
  function add(m: number, a: number, b: number, c: number, h = 0, r = 0) {
    mass += m
    x += m * a
    y += m * b
    z += m * c
    const transverse = (h * h + 3 * r * r) / 12
    pitch += m * (transverse + a * a + b * b)
    yaw += m * (transverse + b * b + c * c)
    roll += m * ((r * r) / 2 + a * a + c * c)
  }
  for (const { n, p, rank, size, base, i: nodeIndex } of layout.rows) {
    const stage = f.stages[count - rank]
    const reservoir = stage?.tanks?.find((t) => t.id === (n.tankId ?? -(2 * nodeIndex + 1)) * 4)
    const fuel = reservoir
      ? reservoir.fuel + reservoir.outlets.length * fuelPump.dry
      : 'fuel' in p && p.fuel && stage?.full
        ? (p.fuel * stage.fuel) / stage.full
        : 0
    const bottom = base - layout.height
    add(p.dry + fuel, 0, bottom + size / 2, 0, size, 1.04)
    const joint = separatorOf(n)
    if (n !== layout.rows.at(-1)?.n && joint) add(joint.dry, 0, bottom, 0, 0.15, 1)
    for (const side of n.sides) {
      const a = partOf(side)
      if (side.slot === 'chute') {
        add(a.dry * side.copies, 0, bottom + size * 0.8, 0, 0.4, 'radial' in a && a.radial ? 1.35 : 0.6)
        continue
      }
      const branch = radial(side)
      if ((branch || side.onRadial) && count < layout.sideRank) continue
      const k = side.copies
      if (!branch) {
        for (let i = 0; i < k; i++) {
          const pos = accessoryPosition(n, base, side, i)
          add(side.slot === 'fins' ? a.dry / 2 : a.dry, pos.x, pos.y - layout.height, pos.z)
        }
        continue
      }
      const body = radialBody(parts.tank[n.index].length, base, side)
      const group = f.stages[0]
      const pumps = group.tanks?.reduce((n, t) => n + t.outlets.length * fuelPump.dry, 0) ?? 0
      // Accessories contribute at their own positions, including surviving single fins.
      const hardware = n.sides.reduce(
        (kg, m) => (m.onRadial ? kg + (partOf(m).dry * m.copies) / (m.slot === 'fins' ? 2 : 1) : kg),
        0,
      )
      const dry = (group.dry - hardware - pumps) / k
      const h = body.length + 3.2
      for (let i = 0; i < k; i++) {
        const angle = side.angle + (2 * Math.PI * i) / k
        const tank = group.tanks?.[i]
        const mass = dry + (tank ? tank.fuel + tank.outlets.length * fuelPump.dry : group.fuel / k)
        add(
          mass,
          body.distance * Math.sin(angle),
          body.bottom - layout.height + h / 2,
          body.distance * Math.cos(angle),
          h,
          body.radius,
        )
      }
    }
  }
  for (const s of f.stages) for (const b of s.rcs ?? []) add(b.fuel, b.x, b.y, b.z)
  x /= mass
  y /= mass
  z /= mass
  return {
    mass,
    x,
    y,
    z,
    length: layout.height,
    pitch: pitch - mass * (x * x + y * y),
    yaw: yaw - mass * (y * y + z * z),
    roll: roll - mass * (x * x + z * z),
  }
}

// Each block has axial and tangential pairs plus an outward-facing nozzle.
// Mix translation with the moment arms of the requested rotations, then
// project onto the mounted nozzles. Exhaust cannot pass through the tank.
export function fireRcs(
  f: Flight,
  center: ReturnType<typeof massProperties>,
  dt: number,
  rho: number,
  steer: number,
  yaw: number,
  roll: number,
  controls?: Translation,
) {
  const result = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 }
  if (!f.rcs) return result
  let remaining = 0
  for (const s of f.stages)
    for (const b of s.rcs ?? []) {
      if (!b.fuel) continue
      const p = parts.utility[b.index]
      if (p.shape !== 'rcs') continue
      const x = b.x - center.x,
        y = b.y - center.y,
        z = b.z - center.z
      const a = steer / (Math.hypot(x, y) || 1)
      const h = yaw / (Math.hypot(z, y) || 1)
      const r = roll / (Math.hypot(x, z) || 1)
      const right = (controls?.slide ?? 0) + a * y + r * z
      const side = (controls?.heave ?? 0) - h * y - r * x
      const radius = Math.hypot(b.x, b.z)
      const sin = b.angle == null ? b.x / radius : Math.sin(b.angle),
        cos = b.angle == null ? b.z / radius : Math.cos(b.angle)
      const tangent = clamp(right * cos - side * sin, -1, 1)
      const radial = clamp(right * sin + side * cos, -1, 0)
      const fx = tangent * cos + radial * sin
      const fy = clamp((controls?.surge ?? 0) - a * x + h * z, -1, 1)
      const fz = radial * cos - tangent * sin
      const demand = Math.abs(tangent) + Math.abs(fy) + Math.abs(radial)
      if (demand > 1e-10 && dt > 0) {
        const used = Math.min(b.fuel, (demand * p.force * dt) / (G0 * p.isp))
        const force = (used * G0 * p.isp * efficiency(p, rho)) / (dt * demand)
        b.fuel -= used
        result.x += fx * force
        result.y += fy * force
        result.z += fz * force
        result.pitch += (y * fx - x * fy) * force
        result.yaw += (z * fy - y * fz) * force
        result.roll += (z * fx - x * fz) * force
        f.jets ??= {}
        f.jets[b.id] = [tangent, fy, radial]
      }
      remaining += b.fuel
    }
  if (!remaining) f.rcs = false
  return result
}

// Rotate the thrust vector by body rates without dividing by sin(pitch) at
// vertical launch. Carry the transverse frame along the same great-circle arc.
export function rotateBody(f: Flight, dt: number) {
  const cb = Math.cos(f.bank),
    sb = Math.sin(f.bank)
  const right = f.rate * cb - (f.yawRate ?? 0) * sb
  const north = f.rate * sb + (f.yawRate ?? 0) * cb
  const rate = Math.hypot(right, north)
  if (Math.abs(north) < 1e-12) f.pitch = wrap(f.pitch + right * dt)
  else {
    const cp = Math.cos(f.pitch),
      sp = Math.sin(f.pitch)
    const c = Math.cos(rate * dt),
      s = Math.sin(rate * dt)
    const a = right / rate,
      b = north / rate
    const along = sp * c + cp * s * a,
      side = s * b
    let turn = Math.atan2(side, along)
    let pitch = Math.atan2(Math.hypot(along, side), cp * c - sp * s * a)
    // Pick the equivalent signed pitch with the smallest heading change.
    if (Math.abs(turn) > Math.PI / 2) {
      turn = wrap(turn + Math.PI)
      pitch = -pitch
    }
    const u = 1 + (c - 1) * a * a,
      v = (c - 1) * a * b
    const e = cp * u - sp * s * a
    const sinBank = v * Math.cos(turn) - e * Math.sin(turn)
    const cosBank =
      (e * Math.cos(turn) + v * Math.sin(turn)) * Math.cos(pitch) + (sp * u + cp * s * a) * Math.sin(pitch)
    f.bank += Math.atan2(sinBank, cosBank)
    f.pitch = pitch
    f.yaw = wrap(f.yaw + turn)
  }
  f.bank = wrap(f.bank + (f.rollRate ?? 0) * dt)
}

// Rotate body-frame forces through bank, pitch and heading, then the local
// orbital basis. +Y is the nose, +X is pitch-right and +Z is navball right.
export function inertialForce(f: Flight, m: Measurement, force: { x: number; y: number; z: number }) {
  const cb = Math.cos(f.bank),
    sb = Math.sin(f.bank)
  const right = cb * force.x + sb * force.z
  const side = cb * force.z - sb * force.x
  const along = right * Math.cos(f.pitch) + force.y * Math.sin(f.pitch)
  const up = force.y * Math.cos(f.pitch) - right * Math.sin(f.pitch)
  const east = along * Math.cos(f.yaw) + side * Math.sin(f.yaw)
  const north = along * Math.sin(f.yaw) - side * Math.cos(f.yaw)
  return {
    x: up * m.ux + east * m.ex + north * m.nx,
    y: up * m.uy + east * m.ey + north * m.ny,
    z: up * m.uz + north * m.nz,
  }
}

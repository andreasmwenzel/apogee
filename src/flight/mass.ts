import { required } from '../required.ts'
import { accessoryPosition, fuelPump, partOf, radial, radialBody, separatorOf } from '../vehicle/assembly.ts'
import { parts } from '../vehicle/catalog.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import type { Flight } from './sim.ts'

// Unit mass at body coordinates relative to the nose. The diagonal moments
// include the cylinder's own inertia and the displacement from the nose.
export function cylinder(x: number, y: number, z: number, h = 0, r = 0) {
  const transverse = (h * h + 3 * r * r) / 12
  return {
    mass: 1,
    x,
    y,
    z,
    pitch: transverse + x * x + y * y,
    yaw: transverse + y * y + z * z,
    roll: (r * r) / 2 + x * x + z * z,
  }
}
type Moments = ReturnType<typeof cylinder>
function empty(): Moments {
  return { mass: 0, x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 }
}
function add(sum: Moments, part: Moments, scale: number) {
  sum.mass += part.mass * scale
  sum.x += part.x * scale
  sum.y += part.y * scale
  sum.z += part.z * scale
  sum.pitch += part.pitch * scale
  sum.yaw += part.yaw * scale
  sum.roll += part.roll * scale
}

type Layout = ReturnType<typeof resolvedGeometry>
const models = new WeakMap<Layout, ReturnType<typeof compileMass>>()

function compileMass(layout: Layout, count: number) {
  const dry = empty()
  // A stage without individual reservoirs drains all its tanks proportionally.
  // Keep both representations independent of any particular flight's fuel.
  const groups = Array.from({ length: count }, empty)
  const tanks = new Map<number, Moments>()
  for (const { n, p, rank, size, base, i } of layout.rows) {
    const bottom = base - layout.height
    const unit = cylinder(0, bottom + size / 2, 0, size, p.diameter / 2)
    add(dry, unit, p.dry)
    if (p.slot === 'tank') {
      add(groups[count - rank], unit, p.fuel)
      tanks.set((n.tankId ?? -(2 * i + 1)) * 4, unit)
    }
    const joint = separatorOf(n)
    if (n !== layout.rows.at(-1)?.n && joint)
      add(
        dry,
        cylinder(0, bottom - layout.rows[i + 1].rise / 2, 0, layout.rows[i + 1].rise || 0.15, 1),
        joint.dry,
      )
    for (const side of n.sides) {
      const a = partOf(side)
      if (side.slot === 'chute') {
        add(
          dry,
          cylinder(0, bottom + size * 0.8, 0, 0.4, 'radial' in a && a.radial ? 1.35 : 0.6),
          a.dry * side.copies,
        )
        continue
      }
      if ((radial(side) || side.onRadial) && count < layout.sideRank) continue
      if (a.slot !== 'tank' && a.slot !== 'boost') {
        for (let copy = 0; copy < side.copies; copy++) {
          const pos = accessoryPosition(n, base, side, copy)
          add(dry, cylinder(pos.x, pos.y - layout.height, pos.z), side.slot === 'fins' ? a.dry / 2 : a.dry)
        }
        continue
      }
      const body = radialBody(parts.tank[n.index], base, side)
      const hardware =
        a.dry + (side.engine != null ? parts.engine[side.engine].dry : 0) + (separatorOf(side)?.dry ?? 0)
      const h = body.length + 3.2
      for (let copy = 0; copy < side.copies; copy++) {
        const angle = side.angle + (2 * Math.PI * copy) / side.copies
        const motor = cylinder(
          body.distance * Math.sin(angle),
          body.bottom - layout.height + h / 2,
          body.distance * Math.cos(angle),
          h,
          body.radius,
        )
        add(dry, motor, hardware)
        add(groups[0], motor, a.fuel)
        if (a.slot === 'tank') tanks.set((side.tankId ?? -(2 * i + 2)) * 4 + copy, motor)
      }
    }
  }
  const model = { dry, groups, tanks }
  models.set(layout, model)
  return model
}

// Detached, empty modules have no command pod, controls or propellant groups to update.
export function dryModule(layout: Layout) {
  return (models.get(layout) ?? compileMass(layout, 1)).dry.mass
}

export function massProperties(f: Flight) {
  const count = f.capsule ? 0 : f.stages.length
  const layout = resolvedGeometry(f.hull ?? f.config, count)
  const model = models.get(layout) ?? compileMass(layout, count)
  const sum = { ...model.dry }
  for (let i = 0; i < count; i++) {
    const stage = f.stages[i]
    if (stage.tanks) {
      for (const tank of stage.tanks) {
        const unit = required(model.tanks.get(tank.id))
        add(sum, unit, tank.fuel + tank.outlets.length * fuelPump.dry)
      }
    } else if (stage.full) add(sum, model.groups[i], stage.fuel / stage.full)
  }
  for (const stage of f.stages) {
    for (const block of stage.rcs ?? []) add(sum, cylinder(block.x, block.y, block.z), block.fuel)
  }
  const { mass } = sum
  const x = sum.x / mass,
    y = sum.y / mass,
    z = sum.z / mass
  return {
    mass,
    x,
    y,
    z,
    length: layout.height,
    pitch: sum.pitch - mass * (x * x + y * y),
    yaw: sum.yaw - mass * (y * y + z * z),
    roll: sum.roll - mass * (x * x + z * z),
  }
}

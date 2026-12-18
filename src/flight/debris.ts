import { type geometry, partOf, separatorOf } from '../vehicle/assembly.ts'
import { parts } from '../vehicle/catalog.ts'
import type { StackNode } from '../vehicle/parts.ts'
import { localScale } from '../world/ground.ts'
import { inertialForce } from './rcs.ts'
import { massProperties } from './mass.ts'
import { measure, type Flight } from './sim.ts'

// Resolve only on fracture. Preserve the tank routing keys of the uncut stack.
export function rowMasses(f: Flight, rows: ReturnType<typeof geometry>['rows']) {
  return rows.map(({ n, p, i, rank }) => {
    let mass = p.dry + (separatorOf(n)?.dry ?? 0)
    const stage = f.stages[f.stages.length - rank]
    if (p.slot === 'tank' && stage?.full) {
      const id = (n.tankId ?? -(2 * i + 1)) * 4
      mass += stage.tanks?.find((t) => t.id === id)?.fuel ?? (p.fuel * stage.fuel) / stage.full
    }
    for (const mount of n.sides) {
      const a = partOf(mount)
      mass += mount.copies * (a.slot === 'fins' ? a.dry / 2 : a.dry)
      if (a.slot === 'tank' || a.slot === 'boost') {
        mass +=
          mount.copies *
          ((separatorOf(mount)?.dry ?? 0) + (mount.engine != null ? parts.engine[mount.engine].dry : 0))
        const side = f.stages[0]
        if (side.full) mass += (mount.copies * a.fuel * side.fuel) / side.full
      }
    }
    return mass
  })
}

// Transfer each surviving interval once, before rebuilding the carrier.
// The wreck event retains only the crushed rows and their exposure times.
export function sectionFactory(f: Flight, layout: ReturnType<typeof geometry>, ground: boolean) {
  const { rows, height } = layout
  const mass = massProperties(f),
    weights = rowMasses(f, rows)
  const scale = mass.mass / weights.reduce((sum, v) => sum + v, 0)
  const m = measure(f)
  return (index: number, p: { nodes: StackNode[]; height: number; radius: number }, axial: number) => {
    const end = index + p.nodes.length
    const center = rows[index].top - p.height / 2
    const arm = center - height - mass.y
    const offset = inertialForce(f, m, { x: 0, y: center - height / 2, z: 0 })
    const velocity = inertialForce(f, m, {
      x: f.rate * arm,
      y: axial * localScale,
      z: -(f.yawRate ?? 0) * arm,
    })
    const base = ground
      ? (Math.abs(Math.cos(f.pitch)) * height) / 2 + Math.abs(Math.sin(f.pitch)) * p.radius
      : height / 2
    f.released ??= []
    f.released.push({
      nodes: p.nodes,
      rank: index + 1,
      anchor: { x: 0, y: 0, z: 0 },
      length: p.height / localScale,
      radius: p.radius / localScale,
      mass: scale * weights.slice(index, end).reduce((sum, v) => sum + v, 0),
      impact: Math.min(...p.nodes.map((n) => partOf(n).impact)),
      x: f.x + (base * m.ux + offset.x) / localScale,
      y: f.y + (base * m.uy + offset.y) / localScale,
      z: f.z + (base * m.uz + offset.z) / localScale,
      vx: f.vx + velocity.x / localScale,
      vy: f.vy + velocity.y / localScale,
      vz: f.vz + velocity.z / localScale,
      pitch: f.pitch,
      yaw: f.yaw,
      bank: f.bank,
      rate: f.rate,
      yawRate: f.yawRate ?? 0,
      rollRate: f.rollRate ?? 0,
      fuel: 0,
      force: 0,
      isp: 0,
      age: 0,
    })
  }
}

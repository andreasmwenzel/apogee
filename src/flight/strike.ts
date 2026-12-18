import { geometry, partOf } from '../vehicle/assembly.ts'
import { massProperties } from './mass.ts'
import { liveNodes, bindStructure } from './structure.ts'
import { mountLoad } from './joints.ts'
import { splitHull } from './wreck.ts'
import { rebuild } from './impact.ts'
import { localScale } from '../world/ground.ts'
import { inertialForce } from './rcs.ts'
import { measure, noseDirection, type Flight } from './sim.ts'

// Redirect a small share of the dissipated energy into axial separation.
// The two sides get opposite impulses. Include the destroyed row as ejecta
// when a strike takes out an end cap. No impulse comes from the flash.
export function ruptureImpulse(above: number, below: number, energy: number) {
  if (above <= 0 || below <= 0 || energy <= 0) return 0
  return Math.sqrt((2 * energy * 0.05) / (1 / above + 1 / below))
}

// A contact impulse acts on one row. Balance the impulse needed to
// accelerate the stack on the far side of each joint. Use remaining
// propellant in the inertial load, never in the material rating.
export function strike(
  f: Flight,
  at: number,
  axial: number,
  transverse: number,
  speed: number,
  budget: number,
) {
  if (speed < 1 || f.end) return false
  const nodes = liveNodes(f)
  const { rows } = geometry({ nodes })
  const mass = massProperties(f)
  const center = mass.length + mass.y
  const hit = rows.findIndex((r) => at >= r.base)
  const index = hit < 0 ? rows.length - 1 : hit
  const struck = rows[index]
  const cuts = new Set<number>(),
    destroyed = new Set<number>()
  const shock = Math.hypot(axial, transverse) / mass.mass
  // A gentle push is distributed through the stack over a longer
  // interval than a hard strike. Do not apply the short pulse rating.
  if (shock < struck.p.impact / 2) return false
  if (shock > struck.p.impact) destroyed.add(index)
  const spin = (transverse * (at - center)) / mass.pitch
  const weights = rows.map((r) => {
    const stage = f.stages[f.stages.length - r.rank]
    if (r.p.slot !== 'tank' || !stage?.full) return r.p.dry
    const id = (r.n.tankId ?? -(2 * r.i + 1)) * 4
    return r.p.dry + (stage.tanks?.find((t) => t.id === id)?.fuel ?? (r.p.fuel * stage.fuel) / stage.full)
  })
  const scale = mass.mass / weights.reduce((a, b) => a + b, 0)
  const loads = []
  for (let i = 1; i < rows.length; i++) {
    const above = rows[i - 1],
      below = rows[i]
    let normal = 0,
      shear = 0,
      bend = 0
    for (const r of index < i ? rows.slice(i) : rows.slice(0, i)) {
      const h = r.base + r.size / 2
      const m = weights[r.i] * scale
      const impulse = m * (transverse / mass.mass + spin * (h - center))
      normal += (m * axial) / mass.mass
      shear += impulse
      bend += impulse * (h - above.base) + (spin * m * r.size ** 2) / 12
    }
    const load = mountLoad(above.p, below.p, normal, shear, bend)
    if (load.ratio > 1 && !destroyed.has(i) && !destroyed.has(i - 1)) loads.push({ i, ...load })
  }
  for (const load of loads.sort((a, b) => b.ratio - a.ratio)) {
    if (load.work > budget) continue
    budget -= load.work
    cuts.add(load.i)
  }
  const keep = Math.min(nodes.length, ...destroyed, ...cuts)
  if (keep === nodes.length) return false
  splitHull(f, nodes, keep, destroyed, cuts, false, 0, 0, f.rate)
  let recoil = 0
  if (f.wreck && destroyed.size) {
    const above = weights.slice(0, index).reduce((a, b) => a + b, 0) * scale
    const below = weights.slice(index + 1).reduce((a, b) => a + b, 0) * scale
    const front = above || weights[index] * scale,
      back = below || weights[index] * scale
    const impulse = ruptureImpulse(front, back, budget)
    recoil = impulse / front
    let row = keep
    for (const p of f.wreck.pieces) {
      if (p.destroy == null) p.axial = localScale * (row < index ? recoil : -impulse / back)
      row += p.nodes.length
    }
  }
  f.throttle = f.thrust = 0
  delete f.node
  delete f.manualBurn
  delete f.dock
  delete f.jets
  f.event = destroyed.size ? partOf(struck.n).name + ' destroyed' : partOf(nodes[keep]).name + ' detached'
  if (!keep) {
    f.end = 'Impact'
    return true
  }
  const remaining = nodes.slice(0, keep)
  delete remaining[keep - 1].separator
  rebuild(f, remaining)
  bindStructure(f)
  // Keep the surviving nose in place as the model shrinks around a new
  // midpoint. Its new center inherits the old rigid velocity field.
  const m = measure(f),
    axis = noseDirection(f, m),
    retained = massProperties(f)
  const shift = (mass.length - retained.length) / (2 * localScale)
  const distance = (retained.y - mass.y) / localScale
  const v = inertialForce(f, m, { x: f.rate * distance, y: 0, z: -(f.yawRate ?? 0) * distance })
  f.x += shift * (m.ux + axis.x)
  f.y += shift * (m.uy + axis.y)
  f.z += shift * (m.uz + axis.z)
  if (f.wreck) f.wreck.coast = { body: f.b.id, x: f.x, y: f.y, z: f.z, vx: f.vx, vy: f.vy, vz: f.vz }
  f.vx += v.x + axis.x * recoil
  f.vy += v.y + axis.y * recoil
  f.vz += v.z + axis.z * recoil
  return true
}

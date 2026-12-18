import { sectionFactory } from './debris.ts'
import { geometry } from '../vehicle/assembly.ts'
import type { StackNode } from '../vehicle/parts.ts'
import { measure, type Flight } from './sim.ts'
import { localScale } from '../world/ground.ts'
import { partRadius } from './joints.ts'

// Only crushed rows belong to the short visual event. Surviving hardware
// leaves the stack as a physical body during this same traversal.
export interface Fragment {
  nodes: StackNode[]
  center: number
  height: number
  radius: number
  destroy: number
}
export interface Wreck {
  time: number
  ground: boolean
  pitch: number
  yaw: number
  bank: number
  air: number
  height: number
  duration: number
  pieces: Fragment[]
  crush?: { time: number; distance: number }[]
  coast?: { body: number; x: number; y: number; z: number; vx: number; vy: number; vz: number }
}
export const lifetime = 5

// Each connected interval becomes one body. Destroyed rows have individual
// contact times so a fast axial impact propagates from the foot to the nose.
export function splitHull(
  f: Flight,
  nodes: StackNode[],
  keep: number,
  destroyed: Set<number>,
  cuts: Set<number>,
  ground: boolean,
  options: { residual?: Map<number, number>; axial?: (index: number) => number },
) {
  const { residual, axial } = options
  if (keep >= nodes.length) return
  const layout = geometry({ nodes }),
    { rows, height } = layout
  let release: ReturnType<typeof sectionFactory> | undefined
  const origin = ground || !keep ? height / 2 : (height + rows[keep - 1].base) / 2
  const pieces: Fragment[] = []
  let duration = 0
  const upright = ground && Math.cos(f.pitch) > 0.5
  // Each crushed row exposes the next one at the speed left after
  // deformation. Include travel to the base of a surviving command stack.
  const crush = [{ time: 0, distance: 0 }]
  const times = new Map<number, number>()
  if (upright && residual)
    for (let i = rows.length - 1; i >= keep; i--) {
      times.set(i, duration)
      const v = residual.get(i)
      if (v == null) break
      const distance = i ? rows[i - 1].base : height
      duration += (distance - rows[i].base) / (localScale * v)
      crush.push({ time: duration, distance })
    }
  for (let first = keep; first < nodes.length;) {
    let end = first + 1
    if (!destroyed.has(first)) while (end < nodes.length && !cuts.has(end) && !destroyed.has(end)) end++
    const top = rows[first].top,
      base = rows[end - 1].base
    const group = nodes.slice(first, end)
    const last = group[group.length - 1]
    group[group.length - 1] = { ...last }
    delete group[group.length - 1].separator
    const section = {
      nodes: group,
      height: top - base,
      radius: Math.max(...rows.slice(first, end).map((r) => partRadius(r.p))),
    }
    if (destroyed.has(first))
      pieces.push({ ...section, center: (base + top) / 2 - origin, destroy: times.get(first) ?? 0 })
    else {
      release ??= sectionFactory(f, layout, ground)
      release(first, section, axial?.(first) ?? 0)
    }
    first = end
  }
  if (!pieces.length) {
    delete f.wreck
    return
  }
  f.wreck = {
    time: f.t,
    ground,
    pitch: f.pitch,
    yaw: f.yaw,
    bank: f.bank,
    air: f.b.H > 0 ? Math.exp((-Math.max(0, Math.hypot(f.x, f.y, f.z) - f.b.R) * 8) / f.b.H) : 0,
    height,
    duration,
    ...(crush.length > 1 ? { crush } : {}),
    pieces,
  }
}

export function crushDistance(w: Wreck, t: number) {
  const points = w.crush
  if (!points) return 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (t < b.time) return a.distance + ((b.distance - a.distance) * (t - a.time)) / (b.time - a.time)
  }
  return points[points.length - 1].distance
}

// A short ballistic coast in the original primary frame. A burn by the
// surviving pilot must never accelerate parts that have already detached.
export function coastOffset(f: Flight, w: Wreck, age: number) {
  const c = w.coast
  if (!c || c.body !== f.b.id) return { x: 0, y: 0, z: 0 }
  const m = measure(f)
  const scale = 1 - (0.5 * age ** 2 * f.b.mu) / Math.hypot(c.x, c.y, c.z) ** 3
  const x = c.x * scale + c.vx * age - f.x
  const y = c.y * scale + c.vy * age - f.y
  const z = c.z * scale + c.vz * age - f.z
  return {
    x: localScale * (x * m.ex + y * m.ey),
    y: localScale * (x * m.ux + y * m.uy + z * m.uz),
    z: -localScale * (x * m.nx + y * m.ny + z * m.nz),
  }
}

import { geometry } from '../vehicle/assembly.ts'
import type { StackNode } from '../vehicle/parts.ts'
import { measure, type Flight } from './sim.ts'
import { localScale } from '../world/ground.ts'
import { partRadius } from './joints.ts'
import { contactPoint, restitution } from './impulse.ts'
import { point, drift, converge, contactStep, friction } from './landing.ts'

// A short local initial-value problem. Store the split once, never a mesh
// or per-frame particles. Distances are in the same units as assembly rows.
export interface Fragment {
  nodes: StackNode[]
  center: number
  height: number
  radius: number
  destroy?: number
  axial?: number
}
export interface Wreck {
  time: number
  ground: boolean
  pitch: number
  yaw: number
  bank: number
  spin: number
  sideways: number
  vertical: number
  gravity: number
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
  speed: number,
  sideways: number,
  spin: number,
  residual?: Map<number, number>,
) {
  if (keep >= nodes.length) return
  const { rows, height } = geometry({ nodes })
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
    const destroy = destroyed.has(first) ? (times.get(first) ?? 0) : undefined
    pieces.push({
      nodes: group,
      center: (base + top) / 2 - origin,
      height: top - base,
      radius: Math.max(...rows.slice(first, end).map((r) => partRadius(r.p))),
      destroy,
    })
    first = end
  }
  f.wreck = {
    time: f.t,
    ground,
    pitch: f.pitch,
    yaw: f.yaw,
    bank: f.bank,
    spin,
    sideways: sideways * localScale,
    vertical: ground ? -Math.sqrt(Math.max(0, speed ** 2 - sideways ** 2)) * localScale : 0,
    gravity: ground ? f.b.gravity * localScale : 0,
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

// Sample from time zero on rewind. Cache only the last completed fixed step.
// A short aftermath can keep running after the parent flight clock stops.
const history = new WeakMap<Fragment, ReturnType<typeof initial>>()
function initial(w: Wreck, p: Fragment) {
  const dx = p.center * Math.sin(w.pitch),
    dy = p.center * Math.cos(w.pitch)
  const h = p.height / 2
  const floor = (Math.abs(Math.cos(w.pitch)) * w.height) / 2 + Math.abs(Math.sin(w.pitch)) * p.radius
  return {
    x: dx,
    y: dy + (w.ground ? floor : 0),
    vx: w.sideways + w.spin * dy + (p.axial ?? 0) * Math.sin(w.pitch),
    vy: w.vertical - w.spin * dx + (p.axial ?? 0) * Math.cos(w.pitch),
    angle: -w.pitch,
    spin: -w.spin,
    mass: 1,
    inertia: (4 * h * h + 3 * p.radius ** 2) / 12,
    tick: 0,
  }
}
export function fragmentPose(w: Wreck, p: Fragment, age: number, grip: keyof typeof friction) {
  const target = Math.floor(Math.min(lifetime, Math.max(0, age)) / contactStep)
  let body = history.get(p)
  if (!body || body.tick > target) {
    body = initial(w, p)
    history.set(p, body)
  }
  while (body.tick < target) {
    body.tick++
    drift(body, w.gravity, contactStep)
    if (!w.ground) continue
    const contacts = []
    let depth = 0
    for (const x of [-p.radius, p.radius])
      for (const y of [-p.height / 2, p.height / 2]) {
        const tip = point(body, x, y)
        if (tip.y > 0) continue
        depth = Math.max(depth, -tip.y)
        const c = contactPoint(body, undefined, tip.x, tip.y, 0, 1)
        contacts.push(() => c.solve(c.closing > 0.5 ? restitution * c.closing : 0, friction[grip]))
      }
    if (depth) {
      converge(contacts)
      body.y += depth
    }
  }
  return { x: body.x, y: body.y, pitch: -body.angle }
}

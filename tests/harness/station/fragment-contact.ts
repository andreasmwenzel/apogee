import type { Body } from '../../../src/world/system.ts'
import type { Vector } from '../../../src/world/ephemeris.ts'
import type { Released } from '../../../src/flight/separation.ts'
import { measure, noseDirection } from '../../../src/flight/sim.ts'
import { inertialForce } from '../../../src/flight/rcs.ts'
import { sweep } from '../../../src/flight/contact.ts'
import { normalImpulse } from '../../../src/flight/impulse.ts'

const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z

function bounds(p: Released, body: Body, dt: number, frame: Released) {
  const state = { ...p, b: body }
  const pose = measure(state)
  const axis = noseDirection(state, pose)
  const half = Math.max(0, p.length / 2 - p.radius)
  const x = Math.abs(axis.x) * half + p.radius,
    y = Math.abs(axis.y) * half + p.radius,
    z = Math.abs(axis.z) * half + p.radius
  // Subtract the common orbital drift before bounding the swept capsules.
  const dx = dt * (frame.vx - p.vx),
    dy = dt * (frame.vy - p.vy),
    dz = dt * (frame.vz - p.vz)
  return {
    p,
    pose,
    shape: {
      axis,
      base: { x: -half * axis.x, y: -half * axis.y, z: -half * axis.z },
      height: p.length,
      length: half * 2,
      center: half,
      radius: p.radius,
    },
    minX: p.x - x + Math.min(dx, 0),
    maxX: p.x + x + Math.max(dx, 0),
    minY: p.y - y + Math.min(dy, 0),
    maxY: p.y + y + Math.max(dy, 0),
    minZ: p.z - z + Math.min(dz, 0),
    maxZ: p.z + z + Math.max(dz, 0),
  }
}
type Piece = ReturnType<typeof bounds>

function arm({ p, pose }: Piece, n: Vector, at: number) {
  const h = at - p.length / 2
  const pitch = h * dot(n, inertialForce(p, pose, { x: 1, y: 0, z: 0 }))
  const yaw = -h * dot(n, inertialForce(p, pose, { x: 0, y: 0, z: 1 }))
  const inertia = (p.mass * (p.length ** 2 + 3 * p.radius ** 2)) / 12
  return {
    pitch: pitch / inertia,
    yaw: yaw / inertia,
    speed: pitch * p.rate + yaw * p.yawRate,
    inverse: 1 / p.mass + (pitch * pitch + yaw * yaw) / inertia,
  }
}

function kick(p: Released, a: ReturnType<typeof arm>, n: Vector, j: number, remaining: number) {
  const dv = j / p.mass
  p.vx += dv * n.x
  p.vy += dv * n.y
  p.vz += dv * n.z
  p.rate += j * a.pitch
  p.yawRate += j * a.yaw
  p.x += remaining * dv * n.x
  p.y += remaining * dv * n.y
  p.z += remaining * dv * n.z
  if (Math.abs(dv) > p.impact) {
    p.hit = p.age
    p.force = 0
  }
}

// One independent impact per body per tick. Rebuild candidates on the next
// tick instead of replaying stale paths after a rebound. Bound dense piles.
export function fragmentContacts(
  body: Body,
  pieces: Released[],
  dt: number,
  bounce: number,
  changed: (p: Released) => void,
) {
  const active = pieces.filter((p) => p.hit == null && p.age > 0)
  if (active.length < 2) return 0
  const boxes = active.map((p) => bounds(p, body, dt, active[0])).sort((a, b) => a.minX - b.minX)
  const contacts = []
  let candidates = 0
  outer: for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i],
      p = a.p
    for (let k = i + 1; k < boxes.length; k++) {
      const b = boxes[k],
        q = b.p
      if (b.minX > a.maxX) break
      if (b.minY > a.maxY || a.minY > b.maxY || b.minZ > a.maxZ || a.minZ > b.maxZ) continue
      if (++candidates > 4096) break outer
      const travel = { x: (q.vx - p.vx) * dt, y: (q.vy - p.vy) * dt, z: (q.vz - p.vz) * dt }
      const hit = sweep(
        a.shape,
        b.shape,
        { x: q.x - p.x - travel.x, y: q.y - p.y - travel.y, z: q.z - p.z - travel.z },
        travel,
      )
      if (hit) contacts.push({ a, b, hit, closing: -dot(travel, hit.normal) / dt })
    }
  }
  contacts.sort((a, b) => a.hit.time - b.hit.time || b.closing - a.closing)
  const used = new Set<Released>()
  for (const { a, b, hit, closing } of contacts) {
    if (used.has(a.p) || used.has(b.p)) continue
    const n = hit.normal,
      l = arm(a, n, hit.left),
      r = arm(b, n, hit.right)
    const speed = closing + l.speed - r.speed
    // Ignore gentle resting contact between adjacent modules at release.
    if (speed < 0.01) continue
    const j = normalImpulse(speed, l.inverse + r.inverse, bounce)
    const remaining = dt * (1 - hit.time)
    kick(a.p, l, n, -j, remaining)
    kick(b.p, r, n, j, remaining)
    used.add(a.p)
    used.add(b.p)
  }
  for (const p of used) changed(p)
  return used.size / 2
}

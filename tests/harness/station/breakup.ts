import { sweep } from '../../../src/flight/contact.ts'
import { impactDefaults } from '../../../src/flight/impact-settings.ts'
import { normalImpulse } from '../../../src/flight/impulse.ts'
import { noseDirection, type Flight } from '../../../src/flight/sim.ts'
import type { Released } from '../../../src/flight/separation.ts'
import type { FlightRoom } from '../../../src/cooperative/room.ts'
import { geometry, partOf } from '../../../src/vehicle/assembly.ts'
import type { StackNode } from '../../../src/vehicle/parts.ts'
import { localScale } from '../../../src/world/ground.ts'
import { rotate } from '../../../src/flight/rotation.ts'

export function daylight(f: Flight, p: Pick<Flight, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>) {
  const v = rotate(f.b, { x: p.vx, y: p.vy, z: p.vz }, 7200)
  Object.assign(p, rotate(f.b, p, 7200), { vx: v.x, vy: v.y, vz: v.z })
}

// Three independently frangible wheels. During the short approach their
// modules share an inertial velocity and drift under the actual gravity field.
export function wheel(f: Flight, index: number, rimTank = 8) {
  const x = 260 + (index - 1) * 44
  const r = f.b.R + 200000
  const modules: Released[] = []
  function build(y: number, z: number, pitch: number, tank: number, utility?: number, dx = 0) {
    const node: StackNode = { slot: 'tank', index: tank, sides: [] }
    if (utility != null) node.sides.push({ slot: 'utility', index: utility, angle: 0, at: 0.5, copies: 2 })
    const nodes = [node]
    const hardware = partOf(node)
    const p: Released = {
      x: x + dx,
      y: r + y,
      z,
      vx: Math.sqrt(f.b.mu / r),
      vy: 0,
      vz: 0,
      nodes,
      rank: 1 + index * 65 + modules.length,
      anchor: { x: 0, y: 0, z: 0 },
      length: geometry({ nodes }).height / localScale,
      radius: hardware.diameter / (2 * localScale),
      mass: hardware.dry + node.sides.reduce((sum, s) => sum + partOf(s).dry * s.copies, 0),
      impact: hardware.impact,
      pitch,
      yaw: Math.PI / 2,
      bank: 0,
      rate: 0,
      rollRate: 0,
      yawRate: 0,
      force: 0,
      fuel: 0,
      isp: 0,
      age: 0,
    }
    modules.push(p)
    return p
  }
  for (let j = 0; j < 32; j++) {
    const a = (j * Math.PI) / 16
    build(
      61 * Math.cos(a),
      61 * Math.sin(a),
      -a - Math.PI / 2,
      j % 8 === 0 ? rimTank : 8,
      j % 4 === 0 ? [2, 7, 1][index] : undefined,
    )
  }
  for (let j = 0; j < 4; j++) {
    const a = (j * Math.PI) / 2
    for (let k = 0; k < 5; k++)
      build(
        (10 + k * 11) * Math.cos(a),
        (10 + k * 11) * Math.sin(a),
        -a,
        k === 0 ? 10 : 11,
        k === 2 ? 4 : undefined,
      )
  }
  for (let j = 0; j < 4; j++) build(0, 0, Math.PI / 2, 10, [9, 5, 11, 10][j], (j - 1.5) * 11).yaw = 0
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4
    build(68 * Math.cos(a), 68 * Math.sin(a), -a, 18, 2)
  }
  // A derelict tank crosses the rim between two wing mounts.
  const rim = [6, 18, 26][index]
  const target = modules[rim],
    a = (rim * Math.PI) / 16
  const incoming = build(
    (61 + 45 * (4 + 2 * index)) * Math.cos(a),
    (61 + 45 * (4 + 2 * index)) * Math.sin(a),
    Math.PI - a,
    [6, 2, 6][index],
  )
  incoming.vy = -45 * Math.cos(a)
  incoming.vz = -45 * Math.sin(a)
  for (const p of modules) daylight(f, p)
  modules.pop()
  return { modules, incoming, target, center: rotate(f.b, { x, y: r, z: 0 }, 7200) }
}

function capsule(f: Flight, p: Released) {
  const axis = noseDirection({ ...p, b: f.b }),
    length = Math.max(0, p.length - 2 * p.radius)
  return {
    axis,
    length,
    height: p.length,
    center: length / 2,
    radius: p.radius,
    base: { x: (-axis.x * length) / 2, y: (-axis.y * length) / 2, z: (-axis.z * length) / 2 },
  }
}

// Only the three inbound tanks need station contact tests. No quadratic
// fragment-pair solver. Resolve the last tick's transit before the next drift.
export function collide(f: Flight, ring: ReturnType<typeof wheel>, room: FlightRoom) {
  const { modules, incoming: p, target: q } = ring
  if (p.hit != null || q.hit != null || !p.age) return false
  const delta = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z }
  const travel = { x: (q.vx - p.vx) / 60, y: (q.vy - p.vy) / 60, z: (q.vz - p.vz) / 60 }
  const hit = sweep(
    capsule(f, p),
    capsule(f, q),
    { x: delta.x - travel.x, y: delta.y - travel.y, z: delta.z - travel.z },
    travel,
  )
  if (!hit) return false
  const n = hit.normal,
    speed = -60 * (travel.x * n.x + travel.y * n.y + travel.z * n.z)
  const settings = room.impacts ?? impactDefaults
  const mass = modules.reduce((sum, m) => sum + m.mass, 0)
  const j = normalImpulse(speed, 1 / p.mass + 1 / mass, settings.restitution)
  if (!j) return false
  p.vx -= (j * n.x) / p.mass
  p.vy -= (j * n.y) / p.mass
  p.vz -= (j * n.z) / p.mass
  if (j / p.mass > p.impact) p.hit = p.age
  room.debris.changed(p)
  // Opposite kicks about the mass centre sum to zero. Scale their kinetic
  // energy to the configured fraction of the energy dissipated in the hit.
  const energy = (j * speed * (1 - settings.restitution)) / 2
  // Calibrate the ring joint threshold against the struck module's impact speed.
  const failed = energy > 0.5 * q.mass * q.impact ** 2 * settings.strength
  const kicks = modules.map(({ rank }) => ({
    x: Math.sin(rank * 17 + 1),
    y: Math.cos(rank * 13),
    z: Math.sin(rank * 7),
  }))
  for (const axis of ['x', 'y', 'z'] as const) {
    const mean = kicks.reduce((sum, k, i) => sum + k[axis] * modules[i].mass, 0) / mass
    for (const k of kicks) k[axis] -= mean
  }
  const work = kicks.reduce(
    (sum, k, i) => sum + (modules[i].mass * (k.x * k.x + k.y * k.y + k.z * k.z)) / 2,
    0,
  )
  const recoil = failed ? energy * settings.recoil : 0
  const scale = Math.sqrt((0.85 * recoil) / work)
  // Spend the remaining share on tumbling about the short axis.
  const spin = Math.sqrt((0.15 * recoil) / work)
  for (const [i, m] of modules.entries()) {
    const k = kicks[i]
    m.vx += (j * n.x) / mass + k.x * scale
    m.vy += (j * n.y) / mass + k.y * scale
    m.vz += (j * n.z) / mass + k.z * scale
    const arm = Math.sqrt((m.length ** 2 + 3 * m.radius ** 2) / 12)
    m.rate += (spin * Math.hypot(k.x, k.y, k.z) * Math.sign(k.z)) / arm
    room.debris.changed(m)
  }
  return true
}

// The wheels coast beside the formation until the pilot elects to send
// the tanks. Translate each approach into its moving target's current frame.
export function impactSequence(room: FlightRoom, ships: Flight[], owner: number) {
  const lead = ships[0]
  const rings = [0, 1, 2].map((i) => {
    const ring = wheel(lead, i)
    room.debris.retain(
      { ...lead, config: ships[i + 1].config, released: ring.modules },
      Number.MAX_SAFE_INTEGER - i,
    )
    return { ...ring, initial: { ...ring.target } }
  })
  room.station = { kind: 'impacts', owner, remaining: rings.length, armed: true }
  let launched = false
  return () => {
    const status = room.station
    if (!status || status.armed || !status.remaining) return
    if (!launched) {
      launched = true
      for (const [i, { target, incoming, initial }] of rings.entries()) {
        for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const)
          incoming[key] += target[key] - initial[key]
        room.debris.retain({ ...lead, released: [incoming] }, Number.MAX_SAFE_INTEGER - rings.length - i)
      }
    }
    for (const ring of rings) if (collide(lead, ring, room)) status.remaining--
  }
}

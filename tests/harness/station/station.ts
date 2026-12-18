import type { FlightRoom, Member } from '../../../src/cooperative/room.ts'
import type { Released } from '../../../src/flight/separation.ts'
import type { Flight } from '../../../src/flight/sim.ts'
import { dryModule, massProperties } from '../../../src/flight/mass.ts'
import { impactDefaults } from '../../../src/flight/impact-settings.ts'
import { rotate } from '../../../src/flight/rotation.ts'
import { compileStructure } from '../../../src/flight/structure.ts'
import { emptyDesign, parts, type StackNode } from '../../../src/vehicle/parts.ts'
import { localScale } from '../../../src/world/ground.ts'
import { resolvedGeometry } from '../../../src/vehicle/resolved.ts'
import { required } from '../../../src/required.ts'
import { fragmentContacts } from '../../../src/flight/fragment-contact.ts'
import { dt } from '../../../src/cooperative/model.ts'
import { command } from '../launch/mission.ts'
import { wheel } from './breakup.ts'

// Passive modules have no tanks to drain or engines to schedule. Compile
// geometry, structure and dry mass once per unique surviving assembly.
export function compileModule(nodes: StackNode[]) {
  const config = { ...emptyDesign(), nodes }
  const layout = resolvedGeometry(config, 1)
  const structure = compileStructure(config, 1)
  return { mass: dryModule(layout), length: layout.height / localScale, parts: structure.ids.size }
}

// Index order in wheel(): rim, four spokes, central spine, outer wings.
// Follow each joint inward to the spine and then to P8's command core.
function connection(i: number) {
  if (i >= 56) return { parent: (i - 56) * 4, separator: 1 }
  if (i >= 52) return { parent: i === 53 ? -1 : i === 52 ? 53 : i - 1, separator: 0 }
  if (i >= 32) return { parent: (i - 32) % 5 === 0 ? 53 : i - 1, separator: (i - 32) % 5 === 0 ? 3 : 2 }
  const spoke = Math.round(i / 8) % 4
  const side = ((i + 4) % 8) - 4
  return side === 0
    ? { parent: 36 + 5 * spoke, separator: 1 }
    : { parent: (i - Math.sign(side) + 32) % 32, separator: 2 }
}

export function installStation(
  room: FlightRoom,
  owner: Member,
  core: Flight,
  count = 6,
  mode: 'crash' | 'descent' | 'manual' = 'manual',
) {
  const crash = mode === 'crash',
    explosive = mode === 'descent'
  // Place the command ship beyond the rim, clear of the spine's ejection
  // path. Preserve the ring positions and the approach relative to P1.
  const hub = { x: core.x, y: core.y, z: core.z }
  if (crash) {
    const berth = rotate(core.b, { x: 0, y: -76, z: -48 }, 7200)
    core.x += berth.x
    core.y += berth.y
    core.z += berth.z
  }
  const cache = new Map<string, ReturnType<typeof compileModule>>()
  const rings = Array.from({ length: count }, (_, bank) => {
    const i = bank % 3
    const { modules, center } = wheel(core, i, explosive ? 10 : 8)
    const shift = rotate(core.b, { x: (bank - (count - 1) / 2) * 44, y: 0, z: 0 }, 7200)
    return modules.map((p, j) => {
      const nodes = required(p.nodes)
      const key = JSON.stringify(nodes)
      const template = cache.get(key) ?? compileModule(nodes)
      cache.set(key, template)
      const { parent, separator } = connection(j)
      p.rank = bank * 64 + j + 1
      p.mass = template.mass + parts.separator[separator].dry
      p.length = template.length
      p.x = hub.x + (p.x - center.x) + shift.x
      p.vx = core.vx
      p.y = hub.y + (p.y - center.y) + shift.y
      p.vy = core.vy
      p.z = hub.z + (p.z - center.z) + shift.z
      p.vz = core.vz
      room.debris.attach(core, p, separator)
      return { p, parent, separator, nodes, offset: { x: p.x - core.x, y: p.y - core.y, z: p.z - core.z } }
    })
  })
  const touched = new Set<Released>()
  if (crash) room.debris.collider = { id: owner.id, core, touched }
  const status = {
    ...(explosive && { kind: 'descent' as const, framingHeight: 164 * localScale }),
    ...(crash && { kind: 'crash' as const, framingHeight: 290 * localScale }),
    owner: owner.id,
    remaining: count * 64,
    armed: true,
  }
  room.station = status
  let attachedMass = rings.flat().reduce((sum, m) => sum + m.p.mass, 0)
  let next = 0
  let detonate = false
  // The baseline deliberately recompiles each child at separation. The live
  // path uses its already resolved template and processes each joint once.
  function release(rebuild = false) {
    const ring = rings[next++]
    const speed = room.impacts?.kick ?? impactDefaults.kick
    const pieces: Released[] = []
    for (const { p, nodes, offset, separator } of ring) {
      if (touched.has(p)) {
        // Preserve the contact point, recoil, spin and damage from the sweep.
        pieces.push(p)
        continue
      }
      if (rebuild) {
        const template = compileModule(nodes)
        p.mass = template.mass + parts.separator[separator].dry
        p.length = template.length
      }
      p.x = core.x + offset.x
      p.y = core.y + offset.y
      p.z = core.z + offset.z
      p.vx = core.vx
      p.vy = core.vy
      p.vz = core.vz
      if (explosive) p.temperature = core.temperature
      pieces.push(p)
    }
    attachedMass -= ring.reduce((sum, m) => sum + m.p.mass, 0)
    const remaining = attachedMass + massProperties(core).mass
    for (const { p, parent } of ring) {
      const other = parent < 0 ? core : ring[parent].p
      if (p.hit != null || (parent >= 0 && ring[parent].p.hit != null)) continue
      const mass = parent < 0 ? remaining : ring[parent].p.mass
      const x = p.x - other.x,
        y = p.y - other.y,
        z = p.z - other.z
      // Alternate spring ratings along a chain so equal opposing kicks
      // do not leave every intermediate module exactly motionless.
      const rating = p.rank % 2 ? 1.6 : 0.4
      const impulse = (rating * speed) / (1 / p.mass + 1 / mass) / Math.hypot(x, y, z)
      p.vx += (x * impulse) / p.mass
      p.vy += (y * impulse) / p.mass
      p.vz += (z * impulse) / p.mass
      other.vx -= (x * impulse) / mass
      other.vy -= (y * impulse) / mass
      other.vz -= (z * impulse) / mass
    }
    if (explosive && detonate) {
      // Each rim charge destroys its tank and drives the adjacent pair apart.
      // Opposite impulses leave the ring's net momentum unchanged.
      for (const i of [0, 8, 16, 24]) {
        const charge = pieces[i],
          a = pieces[(i + 31) % 32],
          b = pieces[i + 1]
        charge.hit = charge.age
        const impulse = (4 * speed) / (1 / a.mass + 1 / b.mass)
        const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
        for (const [x, v] of [
          ['x', 'vx'],
          ['y', 'vy'],
          ['z', 'vz'],
        ] as const) {
          const j = (impulse * (a[x] - b[x])) / distance
          a[v] += j / a.mass
          b[v] -= j / b.mass
        }
      }
    }
    room.debris.retain(core, owner.vessel, core.b, pieces)
    status.remaining -= pieces.length
  }
  let due = 0
  let cutoff = 0
  function step() {
    if (crash) {
      const pieces: Released[] = []
      for (const { f } of [...room.debris.detached, ...room.active()]) {
        if (f.b.id === core.b.id && f.released) pieces.push(...f.released)
      }
      fragmentContacts(core.b, pieces, dt, room.impacts?.restitution ?? impactDefaults.restitution, (p) =>
        room.debris.changed(p),
      )
    }
    if (!next) detonate = !status.armed
    if (touched.size) {
      // A light touch trips only the bank it struck. A ruptured tank
      // triggers the remaining banks in sequence.
      for (const p of touched) if (p.hit != null) status.armed = false
      for (let i = next; i < rings.length; i++) {
        if (!rings[i].some(({ p }) => touched.has(p))) continue
        const first = rings[next]
        rings[next] = rings[i]
        rings[i] = first
        release()
        due = room.tick + 18
      }
      touched.clear()
    }
    if (core.end || !status.remaining) status.armed = false
    if (!status.armed && status.remaining && room.tick >= due) {
      release()
      due = room.tick + 18
    }
    // After the last bank detaches, use the command ship's own motor
    // to leave the cloud on a higher orbit.
    if (crash && !status.remaining && !cutoff && !core.end) {
      command(room, owner, 'throttle', 1)
      cutoff = room.tick + 90
    }
    if (room.tick === cutoff) command(room, owner, 'throttle', 0)
  }
  return { step, release, templates: cache.size, rings }
}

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

export function installStation(room: FlightRoom, owner: Member, core: Flight, count = 6) {
  const cache = new Map<string, ReturnType<typeof compileModule>>()
  const rings = Array.from({ length: count }, (_, bank) => {
    const i = bank % 3
    const { modules } = wheel(core, i)
    const dx = 300 + (bank - (count - 1) / 2) * 44 - (260 + (i - 1) * 44)
    const shift = rotate(core.b, { x: dx, y: 0, z: 0 }, 7200)
    return modules.map((p, j) => {
      const nodes = required(p.nodes)
      const key = JSON.stringify(nodes)
      const template = cache.get(key) ?? compileModule(nodes)
      cache.set(key, template)
      const { parent, separator } = connection(j)
      p.rank = bank * 64 + j + 1
      p.mass = template.mass + parts.separator[separator].dry
      p.length = template.length
      p.x += shift.x
      p.y += shift.y
      p.z += shift.z
      room.debris.attach(core, p, separator)
      return { p, parent, separator, nodes, offset: { x: p.x - core.x, y: p.y - core.y, z: p.z - core.z } }
    })
  })
  const status = { owner: owner.id, remaining: count * 64, armed: true }
  room.station = status
  let attachedMass = rings.flat().reduce((sum, m) => sum + m.p.mass, 0)
  let next = 0
  // The baseline deliberately recompiles each child at separation. The live
  // path uses its already resolved template and processes each joint once.
  function release(rebuild = false) {
    const ring = rings[next++]
    const speed = room.impacts?.kick ?? impactDefaults.kick
    const pieces: Released[] = []
    for (const { p, nodes, offset, separator } of ring) {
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
      pieces.push(p)
    }
    attachedMass -= ring.reduce((sum, m) => sum + m.p.mass, 0)
    const remaining = attachedMass + massProperties(core).mass
    for (const { p, parent } of ring) {
      const other = parent < 0 ? core : ring[parent].p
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
    room.debris.retain(core, owner.vessel, core.b, pieces)
    status.remaining -= pieces.length
  }
  let due = 0
  function step() {
    if (core.end) status.armed = false
    if (!status.armed && status.remaining && room.tick >= due) {
      release()
      due = room.tick + 18
    }
  }
  return { step, release, templates: cache.size, rings }
}

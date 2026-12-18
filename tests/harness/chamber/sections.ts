import { geometry } from '../../../src/vehicle/assembly.ts'
import type { Part } from '../../../src/vehicle/catalog.ts'
import { cylinder } from '../../../src/flight/mass.ts'
import { point, type Pose } from '../../../src/flight/landing.ts'

type CorePart = Part<'pod' | 'tank' | 'engine'>
export interface Section {
  part: CorePart
  mass: number
  h: number
  size: number
  inertia: number
}
export interface Assembly extends Pose {
  label: string
  pieces: Section[]
  rest: number
}

// Fixture order runs from engine to nose. Compile the same axial lengths
// and cylinder moments as flight, including propellant at its own tank.
export function stack(parts: CorePart[], label: string, fill: number): Assembly {
  const nodes = parts.map(({ slot, index }) => ({ slot, index, sides: [] })).reverse()
  const pieces = geometry({ nodes })
    .rows.reverse()
    .map(({ base, size }, i) => {
      const part = parts[i]
      const mass = part.dry + (part.slot === 'tank' ? (part.fuel * fill) / 100 : 0)
      return {
        part,
        mass,
        h: base + size / 2,
        size,
        inertia: mass * cylinder(0, 0, 0, size, part.diameter / 2).pitch,
      }
    })
  return assemble(
    { label, angle: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0, mass: 0, inertia: 0, pieces, rest: 0 },
    pieces,
  )
}

// Recenter fragments without adding a separation kick. The velocity at
// every material point is continuous at the instant of failure.
function assemble(base: Assembly, pieces: Section[]): Assembly {
  const mass = pieces.reduce((m, p) => m + p.mass, 0)
  const h = pieces.reduce((m, p) => m + p.mass * p.h, 0) / mass
  const pos = point(base, 0, h)
  const inertia = pieces.reduce((m, p) => m + p.inertia + p.mass * (p.h - h) ** 2, 0)
  return {
    ...base,
    ...pos,
    mass,
    inertia,
    vx: base.vx - base.spin * (pos.y - base.y),
    vy: base.vy + base.spin * (pos.x - base.x),
    pieces: pieces.map((p) => ({ ...p, h: p.h - h })),
    rest: 0,
  }
}
export function separate(body: Assembly, cuts: Set<Section>) {
  const groups: Section[][] = []
  for (const piece of body.pieces) {
    const last = groups.at(-1)
    if (!last || cuts.has(last[last.length - 1])) groups.push([piece])
    else last.push(piece)
  }
  if (groups.length === 1) return [body]
  return groups.map((g, i) => assemble({ ...body, label: body.label + (i + 1) }, g))
}

export interface Push {
  piece: Section
  x: number
  y: number
}
// Cut the spine conceptually at each joint. The impulse needed to move
// everything below it minus external contact impulses is transmitted by
// that joint. Sum once from the base, including rotation about the COM.
export function jointLoads(body: Assembly, before: Pose, pushes: Push[]) {
  const loads = []
  const ds = body.spin - before.spin
  let x = 0,
    y = 0,
    mass = 0
  const c = Math.cos(body.angle),
    s = Math.sin(body.angle)
  for (let i = 0; i < body.pieces.length - 1; i++) {
    const lower = body.pieces[i],
      upper = body.pieces[i + 1]
    mass += lower.mass
    x += lower.mass * (body.vx - before.vx - ds * lower.h * c)
    y += lower.mass * (body.vy - before.vy - ds * lower.h * s)
    for (const push of pushes)
      if (push.piece === lower) {
        x -= push.x
        y -= push.y
      }
    const axial = Math.abs(y * c - x * s),
      shear = Math.abs(x * c + y * s)
    // Provisional impulse capacity from the weaker neighbor and the reduced
    // mass of the two subassemblies. Side loading has a lower tolerance.
    const limit = (Math.min(lower.part.impact, upper.part.impact) * mass * (body.mass - mass)) / body.mass
    const ratio = Math.hypot(axial, 1.4 * shear) / limit
    loads.push({ lower, upper, axial, shear, ratio })
  }
  return loads
}

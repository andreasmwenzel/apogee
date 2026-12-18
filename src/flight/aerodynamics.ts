import { parallel } from '../vehicle/assembly.ts'
import { clamp } from './orbital-math.ts'
import type { massProperties } from './rcs.ts'
import type { Flight } from './sim.ts'
import { structure, finRoots } from './structure.ts'

function dragCoefficient(mach: number, dot: number) {
  return (
    0.23 + 0.27 * Math.exp(-(((mach - 1.05) / 0.31) ** 2)) + 0.11 * clamp(mach - 1) + 1.15 * (1 - dot * dot)
  )
}

// Scratch belongs to the current hull and is overwritten before advancing
// the roots. It never crosses a geometry change or becomes part of a save.
const incidence = new WeakMap<ReturnType<typeof structure>, { sides: Float64Array; faces: Float64Array }>()

// Take one snapshot of air-relative motion before attitude, fuel and damage
// change. X and Z span the transverse plane; Y points toward the nose.
export function aerodynamicLoads(
  f: Flight,
  center: ReturnType<typeof massProperties>,
  q: number,
  speed: number,
  pitchFlow: number,
  lateralFlow: number,
  axial: number,
  canopy: number,
) {
  if (!q) return
  const lateral = parallel(f.stages[0])
  const core = f.stages[lateral ? 1 : 0]
  const boosters = lateral ? f.stages[0] : undefined
  const area =
    10 + (boosters ? 4 * (boosters.copies ?? 2) : 0) + (core?.extraArea ?? 0) + (boosters?.extraArea ?? 0)
  const cd = dragCoefficient(speed / 336, axial)
  const bodyDrag = f.capsule ? 6.2 + 2 * (1 - axial * axial) : area * cd
  const c = Math.cos(f.bank),
    s = Math.sin(f.bank)
  const right = pitchFlow * c - lateralFlow * s
  const side = pitchFlow * s + lateralFlow * c
  const yawRate = f.yawRate ?? 0,
    rollRate = f.rollRate ?? 0
  // Keep the body lift perpendicular to the flow, rotating its direction
  // about the airflow by the current bank. A capsule only contributes drag.
  let drag = q * (bodyDrag + canopy)
  const lift = f.capsule ? 0 : q * 1.8 * 2 * axial
  const parallelForce = drag + lift * axial * c
  let x = -parallelForce * right - lift * side * s,
    y = -parallelForce * axial + lift * c,
    z = -parallelForce * side + lift * right * s,
    pitch = 0,
    yaw = 0,
    roll = 0
  const model = structure(f)
  if (!model.fins.length) return { x, y, z, pitch, yaw, roll, drag }
  const roots = f.finState && finRoots(model, f.finState)
  let flow = incidence.get(model)
  if (!flow) {
    flow = { sides: new Float64Array(model.fins.length), faces: new Float64Array(model.fins.length) }
    incidence.set(model, flow)
  }
  for (let i = 0; i < model.fins.length; i++) {
    const fin = model.fins[i]
    const rx = fin.x - center.x,
      ry = fin.y - center.y,
      rz = fin.z - center.z
    // The same rigid-body point velocity used at separation. Opposite tips
    // on a pitching craft can see very different angles of attack.
    const localX = (f.rate * ry + rollRate * rz) / speed
    const localZ = (-yawRate * ry - rollRate * rx) / speed
    // Span points out from the tank. The face normal is perpendicular to
    // both span and the longitudinal axis. Windward heating depends on
    // position around the hull, even when the fin flies edge-on.
    const nx = fin.spanZ,
      nz = -fin.spanX
    const normal = right * nx + side * nz
    const face = normal + localX * nx + localZ * nz
    flow.sides[i] = (right + localX) * fin.spanX + (side + localZ) * fin.spanZ
    // The catalogue gives 5 m² per lift unit. A slope of two per radian
    // preserves the original small-angle response of a face-on pair.
    // Unsigned root flex reduces projected area symmetrically.
    const bend = roots?.[i]?.bend ?? 0
    flow.faces[i] = clamp(face, -1, 1) * Math.cos(bend)
    const load = -q * fin.area * 2 * flow.faces[i]
    // Project lift perpendicular to airspeed. Account for drag here at the
    // point of application and once in the vehicle's total drag reading.
    const resistance = q * cd * 0.65 * fin.lift
    drag += resistance
    const along = load * normal + resistance
    const fx = load * nx - along * right
    const fy = -along * axial
    const fz = load * nz - along * side
    x += fx
    y += fy
    z += fz
    pitch += ry * fx - rx * fy
    yaw += rz * fy - ry * fz
    roll += rz * fx - rx * fz
  }
  return { x, y, z, pitch, yaw, roll, drag, flow }
}

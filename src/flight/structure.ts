import { emission, hullCapacity, thermalLimit } from './thermal.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import { measure, type Flight } from './sim.ts'
import { massProperties, inertialForce } from './rcs.ts'
import type { Design, Side } from '../vehicle/parts.ts'
import { spine, accessoryPosition, parallel, radial, compose, mountId } from '../vehicle/assembly.ts'
import { parts } from '../vehicle/catalog.ts'
import { clamp } from './orbital-math.ts'

export interface FinState {
  temperature: number
  bend: number
  rate: number
  damage: number
}

export interface FinLoss {
  id: string
  time: number
  temperature: number
  mass: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

type Craft = Pick<Flight, 'config' | 'hull' | 'stages' | 'capsule'>
const count = (f: Craft) => (f.capsule ? 0 : f.stages.length)

// The launch address allocates a local key once. Materialize it before any filtering.
// A ship's registry ID scopes these keys when comparing different ships.
export function liveNodes(f: Craft) {
  const nodes = structuredClone(resolvedGeometry(f.hull ?? f.config, count(f)).rows.map((row) => row.n))
  for (const [i, n] of nodes.entries()) {
    for (const [j, m] of n.sides.entries())
      m.ids ??= Array.from({ length: m.copies }, (_, k) => mountId(i, j, k))
    if (!parallel(f.stages[0])) n.sides = n.sides.filter((m) => !radial(m) && !m.onRadial)
  }
  return nodes
}

export function compileStructure(config: Design, retained: number) {
  const layout = resolvedGeometry(config, retained)
  const fins: Array<{
    id: string
    rank: number
    x: number
    y: number
    z: number
    angle: number
    area: number
    spanX: number
    spanZ: number
    mass: number
    lift: number
  }> = []
  const ids = new Set<string>()
  for (const { n, i, rank, base } of layout.rows) {
    ids.add('body-' + i)
    for (const [j, m] of n.sides.entries()) {
      if (m.ids && m.ids.length !== m.copies) throw Error('Incomplete mount IDs')
      if ((radial(m) || m.onRadial) && retained < layout.sideRank) continue
      for (let k = 0; k < m.copies; k++) {
        const id = m.ids?.[k] ?? mountId(i, j, k)
        if (ids.has(id)) throw Error('Duplicate part ID')
        ids.add(id)
        if (m.slot !== 'fins') continue
        if (n.slot !== 'tank') throw Error('Fins must attach to a tank')
        const pos = accessoryPosition(n, base, m, k)
        const part = parts.fins[m.index]
        fins.push({
          id,
          rank: m.onRadial ? layout.sideRank : rank,
          angle: pos.angle,
          area: (5 * part.lift) / 2,
          spanX: Math.sin(pos.angle),
          spanZ: Math.cos(pos.angle),
          x: pos.x,
          z: pos.z,
          y: pos.y - layout.height,
          mass: part.dry / 2,
          lift: part.lift / 2,
        })
      }
    }
  }
  // Wetted area of each barrel, tapered joint and the two exposed ends.
  let hullArea = 0
  for (const { p, size, reducers } of layout.rows) {
    hullArea += Math.PI * p.diameter * size
    for (const { from, to, height } of reducers)
      hullArea += ((Math.PI * (from + to)) / 2) * Math.hypot(height, (from - to) / 2)
  }
  if (layout.rows.length)
    hullArea +=
      (Math.PI / 4) * (layout.rows[0].p.diameter ** 2 + layout.rows[layout.rows.length - 1].p.diameter ** 2)
  return { config, retained, ids, fins, hullArea }
}

const models = new WeakMap<Flight, ReturnType<typeof compileStructure>>()
export function structure(f: Flight) {
  const config = f.hull ?? f.config
  const old = models.get(f)
  if (old?.config === config && old.retained === count(f)) return old
  const model = compileStructure(config, count(f))
  models.set(f, model)
  return model
}

// Old impacts filtered whole mounts, keeping the original order. Recover
// launch addresses before assigning temperatures or consuming RCS fuel.
export function restoreMounts(f: Flight) {
  const nodes = f.hull?.nodes
  if (!nodes || nodes.some((n) => n.sides.some((m) => m.ids))) return
  const original = spine(f.config)
  const remap = new Map<string, string>()
  for (const [i, n] of nodes.entries()) {
    let cursor = 0
    for (const [j, m] of n.sides.entries()) {
      const index = original[i]?.sides.findIndex(
        (part, k) =>
          k >= cursor && part.slot === m.slot && part.index === m.index && part.copies === m.copies,
      )
      if (index == null || index < 0) continue
      cursor = index + 1
      m.ids = Array.from({ length: m.copies }, (_, k) => {
        const id = mountId(i, index, k)
        remap.set(mountId(i, j, k), id)
        return id
      })
    }
  }
  for (const stage of f.stages)
    for (const block of stage.rcs ?? []) block.id = remap.get(block.id) ?? block.id
}

export function bindStructure(f: Flight) {
  const model = structure(f)
  const state: Record<string, FinState> = {}
  for (const { id } of model.fins)
    state[id] = f.finState?.[id] ?? { temperature: f.temperature, bend: 0, rate: 0, damage: 0 }
  if (model.fins.length) f.finState = state
  else delete f.finState
  return model
}

// Binding replaces the state table on staging, damage and restore. Resolve
// IDs once per binding, so both solvers can read the same roots by index.
// Keep references outside the serializable flight, including on rehearsals.
const bindings = new WeakMap<
  ReturnType<typeof structure>,
  { table: Record<string, FinState>; roots: FinState[] }
>()
export function finRoots(model: ReturnType<typeof structure>, table: Record<string, FinState>) {
  const old = bindings.get(model)
  if (old?.table === table) return old.roots
  const roots = model.fins.map((fin) => table[fin.id])
  bindings.set(model, { table, roots })
  return roots
}

// A damped root hinge in radians. The previous bend changes projected area at
// the next substep. Heat flux is W/m² and the exposed skin stores J/(m² K).
export function flex(s: FinState, pressure: number, dt: number, stiffness: number) {
  const h = Math.min(dt, 1 / 60)
  if (pressure > 0) {
    s.rate += (pressure / 4200 - 225 * stiffness * s.bend - 22 * s.rate) * h
    s.bend = clamp(s.bend + s.rate * h, 0, 0.65)
  } else {
    s.bend *= Math.exp(-12 * dt)
    s.rate *= Math.exp(-22 * dt)
  }
}
const finCapacity = 900 // J/(m² K)
const contact = 32 // W/(m² K)

// Hold the hull fixed during one local update, linearize emission at the
// initial temperature and integrate the contact flux over that same curve.
// Return J/m² taken from the skin. The caller commits all reactions together.
export function heatFin(
  s: FinState,
  heat: number,
  skin: number,
  dt: number,
  environment = emission * 285 ** 4,
) {
  const steps = Math.max(1, Math.ceil(dt / 5))
  const h = dt / steps
  let exchange = 0
  for (let i = 0; i < steps; i++) {
    const t = s.temperature
    const loss = emission * t * t * t
    const slope = contact + 4 * loss
    const scale = (slope * h) / finCapacity
    const net = heat + environment + contact * (skin - t) - loss * t
    const delta = net / slope
    const fraction = -Math.expm1(-scale)
    const average = scale < 1e-6 ? scale / 2 : 1 - fraction / scale
    exchange += contact * h * (skin - t - delta * average)
    s.temperature = Math.max(3, t + delta * fraction)
  }
  return exchange
}
export function jointStrength(s: FinState) {
  // Retain a quarter of cold strength so a routine climb survives.
  return 260000 * (1 - 0.75 * clamp((s.temperature - 390) / 320))
}
export function jointFailure(s: FinState, pressure: number, dt: number) {
  const strength = jointStrength(s)
  const overload = pressure / strength - 1
  if (overload > 0) s.damage = clamp(s.damage + dt * overload * 4)
  return s.damage >= 1
}

export function advanceFin(
  s: FinState,
  side: number,
  q: number,
  flux: number,
  skin: number,
  dt: number,
  stiffness = 1,
  environment?: number,
  face = clamp(side, -1, 1) * Math.cos(s.bend),
) {
  // A root supports a baseline axial load plus the magnitude of the
  // transverse face load. Heating depends on windward exposure instead.
  const incidence = clamp(side, -1, 1) * Math.cos(s.bend)
  const pressure = q * (1 + 1.6 * Math.abs(face))
  flex(s, pressure, dt, stiffness)
  const exchange = heatFin(s, flux * Math.max(0.1, 1 + 2 * incidence), skin, dt, environment)
  jointFailure(s, pressure, dt)
  return exchange
}

function survivingCopies(m: Side, failed: Set<string>): Side[] {
  if (m.slot !== 'fins' || !m.ids?.some((id) => failed.has(id))) return [m]
  return m.ids.flatMap((id, k) =>
    failed.has(id)
      ? []
      : [
          {
            ...m,
            ids: [id],
            ...(m.onRadial
              ? { radialCopy: m.radialCopy ?? k }
              : { angle: m.angle + (2 * Math.PI * k) / m.copies }),
            copies: 1,
          },
        ],
  )
}

export function advanceStructure(
  f: Flight,
  pitchFlow: number,
  dt: number,
  lateralFlow = 0,
  flow?: { sides: Float64Array; faces: Float64Array },
  environment?: number,
) {
  if (!f.finState) return
  const model = structure(f)
  const roots = finRoots(model, f.finState)
  let failed: Set<string> | undefined
  const vacuum = !f.q && !f.heatFlux
  const bendDecay = vacuum ? Math.exp(-12 * dt) : 0,
    rateDecay = vacuum ? Math.exp(-22 * dt) : 0
  const cos = Math.cos(f.bank),
    sin = Math.sin(f.bank)
  const right = pitchFlow * cos - lateralFlow * sin
  const sideFlow = pitchFlow * sin + lateralFlow * cos
  let previous = NaN,
    next = 0,
    exchange = 0,
    energy = 0
  for (let i = 0; i < model.fins.length; i++) {
    const fin = model.fins[i]
    const state = roots[i]
    if (vacuum) {
      // Identical temperatures have identical solutions in the same bath.
      state.bend *= bendDecay
      state.rate *= rateDecay
      if (state.temperature === previous) state.temperature = next
      else {
        previous = state.temperature
        exchange = heatFin(state, 0, f.temperature, dt, environment)
        next = state.temperature
      }
    } else {
      const side = flow?.sides[i] ?? right * fin.spanX + sideFlow * fin.spanZ
      const face =
        flow?.faces[i] ?? clamp(right * fin.spanZ - sideFlow * fin.spanX, -1, 1) * Math.cos(state.bend)
      exchange = advanceFin(state, side, f.q, f.heatFlux, f.temperature, dt, 1, environment, face)
    }
    energy += exchange * fin.area
    if (state.damage >= 1) {
      failed ??= new Set()
      failed.add(fin.id)
    }
  }
  f.temperature = Math.max(3, f.temperature - energy / (model.hullArea * hullCapacity(f)))
  f.peakHeat = Math.max(f.peakHeat, f.temperature)
  if (f.temperature > thermalLimit(f) && !f.end) {
    f.end = 'Thermal failure'
    f.throttle = 0
  }
  if (!failed) return
  const before = massProperties(f)
  const m = measure(f)
  const nodes = liveNodes(f)
  for (const n of nodes) n.sides = n.sides.flatMap((m) => survivingCopies(m, failed))
  // Every loose part keeps its velocity at the split. The remaining centre
  // moves by the opposite mass-weighted offset. There is no separation kick.
  const shift = { x: 0, y: 0, z: 0 }
  let retained = before.mass
  function motion(x: number, y: number, z: number) {
    const yaw = f.yawRate ?? 0,
      roll = f.rollRate ?? 0
    const delta = inertialForce(f, m, { x, y, z })
    const v = inertialForce(f, m, {
      x: f.rate * y + roll * z,
      y: -f.rate * x + yaw * z,
      z: -yaw * y - roll * x,
    })
    return {
      x: f.x + delta.x,
      y: f.y + delta.y,
      z: f.z + delta.z,
      vx: f.vx + v.x,
      vy: f.vy + v.y,
      vz: f.vz + v.z,
    }
  }
  for (const fin of model.fins) {
    if (!failed.has(fin.id)) continue
    const host = f.stages[f.stages.length - fin.rank]
    host.dry -= fin.mass
    host.lift = Math.max(0, (host.lift ?? 0) - fin.lift)
    const { id, mass } = fin
    const x = fin.x - before.x,
      y = fin.y - before.y,
      z = fin.z - before.z
    shift.x -= mass * x
    shift.y -= mass * y
    shift.z -= mass * z
    retained -= mass
    f.finLosses ??= []
    f.finLosses.push({ id, time: f.t, temperature: f.finState[id].temperature, mass, ...motion(x, y, z) })
  }
  Object.assign(f, motion(shift.x / retained, shift.y / retained, shift.z / retained))
  f.hull = compose(f.config, nodes)
  bindStructure(f)
}

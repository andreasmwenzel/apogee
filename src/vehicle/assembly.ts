import { tankPorts, attachPipes, fuelPump, type Reservoir } from './plumbing.ts'
import { required } from '../required.ts'
import type { Part, Slot, AxialSlot, SurfaceSlot } from './catalog.ts'
import type { Assembly, Surface } from './parts.ts'
import { record, list, integer, finite } from '../validation.ts'
import type { Design, Side, StackNode } from './parts.ts'
// Axial parts run from nose to tail. Radial parts travel with their parent tank.
import { parts } from './catalog.ts'

export { fuelPump }
export function chuteMount(index: number) {
  const p = parts.chute[index]
  return p.radial ? 'radial' : p.drogue ? 'drogue' : 'main'
}
function tankLoad(value: unknown, count: number) {
  if (!list(value) || value.length !== count || !value.every((v) => integer(v) && v >= 0 && v <= 100))
    return {}
  return { fills: value.map(Number) }
}
const tankKey = (id: unknown) =>
  integer(id) && id > 0 && Number.isSafeInteger(id * 4 + 3) ? { tankId: id } : {}

export interface Jet {
  id: string
  index: number
  fuel: number
  x: number
  y: number
  z: number
}
export interface Stage {
  tanks?: Reservoir[]
  name: string
  dry: number
  fuel: number
  full: number
  force: number
  isp: number
  seaIsp?: number
  node?: number
  part?: string
  separator?: string | null
  airStart?: boolean
  early?: boolean
  split?: boolean
  armed?: boolean
  waiting?: boolean
  copies?: number
  lift?: number
  extraArea?: number
  radiators?: number
  length?: number
  rcs?: Jet[]
}

export interface Point {
  host?: number
  branch?: number
  insert?: number
  replace?: number
  at?: number
  angle?: number
}
const axis = ['pod', 'upper', 'tank', 'engine'] as const
export const axial = (slot: unknown): slot is AxialSlot => axis.some((k) => k === slot)
const surface = (slot: unknown): slot is SurfaceSlot =>
  slot === 'separator' || slot === 'fins' || slot === 'boost' || slot === 'utility' || slot === 'tank'

export function partOf<K extends Slot>(n: { slot: K; index: number }): Part<K>
export function partOf(n: { slot: Slot; index: number }): Part {
  return parts[n.slot][n.index]
}
export const parallel = (s?: Pick<Stage, 'airStart'>) => s?.airStart !== undefined
export const radial = (n: Side): n is Surface & { slot: 'boost' | 'tank' } =>
  n.slot === 'boost' || n.slot === 'tank'
export function spine(c: Partial<Design>): StackNode[] {
  if (c.nodes) return c.nodes
  const nodes: StackNode[] = []
  for (const slot of axis) {
    const index = c[slot]
    if (index == null) continue
    const n: StackNode = { slot, index, sides: [] }
    if (slot === 'tank') {
      if (c.boost) n.sides.push({ slot: 'boost', index: c.boost, copies: 2, angle: Math.PI / 2, at: 0.5 })
      if (c.fins) n.sides.push({ slot: 'fins', index: c.fins, copies: 2, angle: Math.PI / 2, at: 0 })
      for (const m of c.mounts ?? []) n.sides.push({ ...m, slot: 'utility', copies: 1 })
    }
    nodes.push(n)
  }
  return legacyJoints(nodes)
}
// Only pre-separator blueprints have built-in, massless release joints.
export function legacyJoints(nodes: StackNode[]) {
  for (const [i, n] of nodes.entries()) {
    if (['upper', 'engine'].includes(n.slot) && i < nodes.length - 1) n.separator ??= -1
    for (const m of n.sides.filter(radial)) m.separator ??= -1
  }
  return nodes
}
export const separatorOf = (n?: { separator?: number }) =>
  n?.separator == null ? undefined : parts.separator[n.separator]
function joint(index: unknown, side: boolean) {
  if (!integer(index)) return {}
  const p = parts.separator[index]
  return index === -1 || (p && !!p.radial === side) ? { separator: index } : {}
}
type Joint =
  | { host: number; branch: number; target: Surface }
  | { host: number; branch?: never; target: StackNode }
export function mounts(nodes: StackNode[], side = false, allowOpen = false): Joint[] {
  const points: Joint[] = []
  for (const [host, n] of nodes.entries()) {
    if (side) {
      for (const [branch, m] of n.sides.entries()) if (radial(m)) points.push({ host, branch, target: m })
    } else if (
      ['engine', 'upper', 'pod'].includes(n.slot) &&
      (allowOpen || host < nodes.length - 1 || n.slot === 'pod' || n.separator != null)
    )
      points.push({ host, target: n })
  }
  return points
}
export function restoreSide(m: unknown): Side | undefined {
  if (!record(m) || !integer(m.index)) return
  if (m.slot === 'chute' && parts.chute[m.index]) {
    return {
      slot: 'chute',
      index: m.index,
      copies: parts.chute[m.index].radial ? (m.copies === 4 ? 4 : 2) : 1,
      ...(integer(m.group) && m.group >= 0 && { group: m.group }),
      ...(integer(m.offset) && m.offset > 0 && { offset: m.offset }),
    }
  }
  if (m.slot === 'separator' && !parts.separator[m.index]?.radial) return
  if (!surface(m.slot) || !parts[m.slot][m.index] || !finite(m.at) || !finite(m.angle)) return
  return {
    ...((m.slot === 'tank' || m.slot === 'boost') && joint(m.separator, true)),
    slot: m.slot,
    index: m.index,
    at: Math.max(0, Math.min(1, m.at)),
    angle: m.angle,
    copies: m.copies === 4 ? 4 : m.slot === 'utility' && m.copies !== 2 ? 1 : 2,
    ...(m.slot === 'tank' && tankKey(m.tankId)),
    ...(m.slot === 'tank' && tankLoad(m.fills, m.copies === 4 ? 4 : 2)),
    ...(m.slot === 'tank' ? { engine: integer(m.engine) && parts.engine[m.engine] ? m.engine : null } : {}),
  }
}
export function restoreNodes(input: unknown): StackNode[] {
  if (!list(input) || input.length > 32) return []
  const nodes: StackNode[] = []
  for (const item of input) {
    if (!record(item)) continue
    const { slot, index, sides, split, separator } = item
    if (!axial(slot) || !integer(index) || !parts[slot][index]) continue
    nodes.push({
      ...((slot === 'tank' || slot === 'upper') && tankKey(item.tankId)),
      ...((slot === 'tank' || slot === 'upper') && tankLoad(item.fills, 1)),
      ...(slot !== 'tank' && joint(separator, false)),
      ...(split === true && ['engine', 'upper'].includes(slot) && { split: true }),
      slot,
      index,
      sides: list(sides)
        ? sides
            .slice(0, 16)
            .map(restoreSide)
            .filter((m) => m !== undefined)
            .filter(
              (m, i, all) =>
                m.slot !== 'chute' ||
                all.findIndex((a) => a.slot === 'chute' && chuteMount(a.index) === chuteMount(m.index)) === i,
            )
            .filter((m) => surfaceHost(slot, partOf(m)))
        : [],
    })
  }
  return nodes
}
// Preserve the scalar fields used by telemetry, paint, old saves and research.
export function compose(c: Design, nodes: StackNode[]): Assembly {
  const result: Assembly = {
    ...c,
    joints: true,
    nodes,
    pod: null,
    tank: null,
    engine: null,
    upper: null,
    boost: 0,
    fins: 0,
    mounts: [],
  }
  for (const n of nodes) {
    result[n.slot] = n.index
    for (const m of n.sides) {
      if (m.slot === 'utility') {
        for (let i = 0; i < m.copies; i++)
          result.mounts.push({ index: m.index, at: m.at, angle: m.angle + (2 * Math.PI * i) / m.copies })
      } else if (m.slot === 'boost' || m.slot === 'fins') result[m.slot] = m.index
    }
  }
  return result
}
export function problem(c: Design) {
  const nodes = spine(c)
  if (!nodes.length) return 'Empty bay'
  if (nodes[0].slot !== 'pod') return 'No command module'
  if (nodes.length === 1) return 'No propulsion'
  let tanks = 0,
    side = false
  for (const [i, n] of nodes.entries()) {
    if (i && n.slot === 'pod') return 'Multiple command modules'
    if (n.slot === 'tank') {
      tanks++
      if (n.sides.some((m) => m.slot === 'separator'))
        return 'Attach side tanks or boosters to the radial separator'
      for (const m of n.sides.filter(radial)) {
        if (side) return 'Multiple radial propulsion groups'
        if (m.slot === 'tank' && m.engine == null) return 'Side tanks need engines'
        side = true
      }
    }
    if (n.slot === 'engine') {
      if (!tanks) return 'Engine needs a tank above'
      tanks = 0
      if (side && i < nodes.length - 1) return 'Side propulsion on upper stage'
    }
    if (n.slot === 'upper' && tanks) return 'Unpowered tank above stage'
  }
  if (tanks) return 'Open tank outlet'
  if (nodes.at(-1)?.separator != null) return 'Open separator joint'
  if (mounts(nodes, false).some(({ target: n }) => n.separator == null && n.slot !== 'pod'))
    return 'Needs inline separator'
  if (mounts(nodes, true).some(({ target: m }) => m.separator == null)) return 'Needs radial separator'
  return null
}
export function hardware(c: Design) {
  return spine(c)
    .flatMap((n) => [
      partOf(n),
      separatorOf(n),
      ...n.sides.flatMap((m) => [
        partOf(m),
        separatorOf(m),
        ...(m.engine != null ? [parts.engine[m.engine]] : []),
      ]),
    ])
    .filter((p) => p !== undefined)
}
export function removeSeparator(c: Design, i: number, j?: number) {
  const nodes = structuredClone(spine(c))
  const target = j == null ? nodes[i] : nodes[i].sides[j]
  if (j != null && target.slot === 'separator') nodes[i].sides.splice(j, 1)
  else delete target.separator
  return compose(c, nodes)
}
export function drop(c: Design, i: number, j?: number, engine = false) {
  const nodes = structuredClone(spine(c))
  if (!nodes[i]) return c
  if (j == null) nodes.splice(i, 1)
  else if (engine) nodes[i].sides[j].engine = null
  else nodes[i].sides.splice(j, 1)
  return compose(c, nodes)
}
export const surfaceHost = (slot: string | undefined, p: Part) =>
  p.slot === 'chute'
    ? slot === 'pod'
    : slot === 'tank' ||
      (slot === 'upper' &&
        p.slot === 'utility' &&
        (p.shape === 'rcs' || !!p.torque || !!p.generation || !!p.battery))
export const mountHeight = (p: Part, at: number) =>
  (p.slot === 'upper' ? 0.18 : 1.23) + ('length' in p ? p.length * at : 0)
export const mountId = (i: number, j: number, k: number) => i + '-' + j + '-' + k

export function quickPoint(c: Design, p: Part, angle = 0): Point | undefined {
  const nodes = spine(c)
  const i = nodes.findLastIndex((n) => n.slot === p.slot)
  if (p.slot === 'separator') {
    const points = mounts(nodes, p.radial).reverse()
    if (p.radial && !points.length) {
      const host = nodes.findLastIndex((n) => n.slot === 'tank')
      if (host >= 0) return { host, angle: angle + Math.PI / 2, at: 0.5 }
    }
    return (
      points.find(({ target }) => target.separator == null && target.slot !== 'pod') ??
      points.find(({ target }) => target.separator == null) ??
      points.find(({ target }) => target.separator !== p.index) ??
      (!p.radial ? mounts(nodes, false, true).find(({ target }) => target.separator == null) : undefined)
    )
  }
  if (p.slot === 'tank' || (p.slot === 'boost' && p.index)) {
    for (const [host, n] of nodes.entries()) {
      const branch = n.sides.findIndex((m) => m.slot === 'separator')
      if (branch >= 0) return { host, branch }
    }
  }
  if (p.slot === 'chute') return { host: nodes.findIndex((n) => n.slot === 'pod') }
  if (['boost', 'utility', 'fins'].includes(p.slot)) {
    // Quick-fit to the last surviving stage. Drag to choose another mount.
    const host = surfaceHost('upper', p)
      ? nodes.findIndex((n) => surfaceHost(n.slot, p))
      : nodes.findLastIndex((n) => n.slot === 'tank')
    if (host < 0) return
    if (p.slot === 'utility') {
      for (const at of [0.6, 0.3, 0.85, 0.1])
        for (const offset of [0, Math.PI, Math.PI / 4, -Math.PI / 4]) {
          const point = { host, at, angle: angle + offset }
          if (place(c, p, point)) return point
        }
      return
    }
    return { host, at: p.slot === 'fins' ? 0 : 0.5, angle: Math.PI / 2 }
  }
  if (p.slot === 'tank' && nodes.at(-1)?.separator != null) return { insert: nodes.length }
  if (p.slot === 'engine') {
    for (const [host, n] of nodes.entries()) {
      const branch = n.sides.findIndex((m) => m.slot === 'tank' && m.engine == null)
      if (branch >= 0) return { host, branch }
    }
    if (nodes.at(-1)?.slot === 'tank') return { insert: nodes.length }
  }
  if (i >= 0 && (nodes[i].index !== p.index || p.slot === 'pod' || p.slot === 'engine')) return { replace: i }
  if (p.slot === 'pod') return { insert: 0 }
  if (p.slot === 'upper') return { insert: nodes[0]?.slot === 'pod' ? 1 : 0 }
  if (p.slot === 'tank' && nodes.at(-1)?.slot === 'engine') return { insert: nodes.length - 1 }
  return { insert: nodes.length }
}
export function place(c: Design, p: Part, point?: Point, mode = 1, moving?: Side | StackNode) {
  if (!point) return
  const nodes = structuredClone(spine(c))
  const { slot, index } = p
  if (slot === 'separator' && (!p.radial || point.branch != null)) {
    const pointOnShip = mounts(nodes, p.radial, true).find(
      (m) => m.host === point.host && m.branch === point.branch,
    )
    if (!pointOnShip) return
    pointOnShip.target.separator = index
    return compose(c, nodes)
  }
  if (point.replace != null) {
    const n = nodes[point.replace]
    if (!n || n.slot !== slot) return
    n.index = index
  } else if (point.insert != null) {
    if (!axial(slot) || nodes.length >= 32) return
    if (slot === 'pod' && (point.insert !== 0 || nodes.some((n) => n.slot === 'pod'))) return
    if (slot !== 'pod' && point.insert === 0 && nodes[0]?.slot === 'pod') return
    if (moving && !moving.sides) return
    nodes.splice(point.insert, 0, moving ?? { slot, index, sides: [] })
  } else {
    if (point.host == null) return
    const n = nodes[point.host]
    if (slot === 'chute') {
      if (n?.slot !== 'pod' || (moving && moving.slot !== 'chute')) return
      const fitted = n.sides.find((m) => m.slot === 'chute' && chuteMount(m.index) === chuteMount(index))
      if (fitted) {
        if (moving || fitted.index === index) return
        const old = fitted.index
        fitted.index = index
        const result = compose(c, nodes)
        if (c.stageOrder)
          result.stageOrder = c.stageOrder.map((row) =>
            row.map((id) => (id === 'c' + old ? 'c' + index : id)),
          )
        return result
      }
      n.sides.push(moving ?? { slot, index, copies: p.radial ? (mode === 4 ? 4 : 2) : 1 })
      return compose(c, nodes)
    }
    if (!surfaceHost(n?.slot, p)) return
    const socket = point.branch == null ? undefined : n.sides[point.branch]
    if (slot === 'engine') {
      if (socket?.slot !== 'tank') return
      socket.engine = index
    } else {
      if (!surface(slot)) return
      // A bare separator owns the symmetry until its branch is installed.
      // A finished branch has the same representation in either build order.
      if (point.branch != null) {
        if (socket?.slot !== 'separator' || !(slot === 'tank' || (slot === 'boost' && index))) return
        n.sides.splice(point.branch, 1)
        mode = socket.copies
      }
      const { angle, at } = socket?.slot === 'separator' ? socket : point
      if (angle == null || at == null) return
      const previous = moving ?? n.sides.find((m) => m.slot === slot)
      if (slot === 'boost' || slot === 'fins') n.sides = n.sides.filter((m) => m.slot !== slot)
      if ((slot === 'boost' || slot === 'fins') && !index) return compose(c, nodes)
      if (n.sides.length >= 16) return
      const copies = mode === 4 ? 4 : slot === 'utility' && mode === 1 ? 1 : 2
      const m: Surface = { slot, index, angle, at, copies }
      if (socket) m.separator = socket.index
      else if (radial(m) && previous?.separator != null) m.separator = previous.separator
      if (slot === 'tank') {
        m.engine = moving?.engine ?? null
        if (moving?.copies && moving.tankId) m.tankId = moving.tankId
        if (moving?.fills)
          m.fills = Array.from({ length: copies }, (_, k) => moving.fills?.[k % moving.fills.length] ?? 100)
      }
      if (
        (radial(m) || m.slot === 'separator') &&
        (nodes.some((t) => t.sides.some((s) => radial(s) || s.slot === 'separator')) ||
          nodes.slice(point.host + 1, -1).some((t) => ['engine', 'upper'].includes(t.slot)))
      )
        return
      if (slot === 'utility') {
        for (const existing of n.sides.filter((a): a is Surface => a.slot === 'utility')) {
          for (let i = 0; i < Math.max(copies, existing.copies); i++) {
            const diff = m.angle - existing.angle + (i * 2 * Math.PI) / Math.max(copies, existing.copies)
            if (
              Math.hypot(
                2 * Math.sin(diff / 2),
                (m.at - existing.at) *
                  (n.slot === 'upper' ? parts.upper[n.index].length : parts.tank[n.index].length),
              ) < 0.71
            )
              return
          }
        }
      }
      n.sides.splice(point.branch ?? n.sides.length, 0, m)
    }
  }
  return compose(c, nodes)
}

export const parachutes = (c: Partial<Design>) =>
  spine(c)
    .find((n) => n.slot === 'pod')
    ?.sides.filter((m) => m.slot === 'chute') ?? []
export const parachute = (c: Partial<Design>) => parachutes(c)[0]
export const capsuleMass = (c: Design) =>
  parts.pod[required(c.pod, 'Command pod required')].dry +
  parachutes(c).reduce((kg, m) => kg + partOf(m).dry * m.copies, 0)

export function compile(c: Design): Stage[] {
  const stack: Stage[] = []
  let stage: (Stage & { length: number; lift: number; radiators: number }) | undefined
  let side: Stage | undefined
  let ring: Part<'separator'> | undefined
  const layout = geometry(c)
  for (const { n, p, i, base } of layout.rows) {
    if (p.slot === 'pod') {
      ring = separatorOf(n)
      continue
    }
    if (p.slot === 'upper') {
      stack.push({
        node: i,
        part: p.name,
        split: !!n.split,
        separator: ring?.name ?? null,
        name: 'Orbital stage',
        dry: p.dry + (ring?.dry ?? 0),
        fuel: p.fuel,
        full: p.fuel,
        force: p.force,
        isp: p.isp,
        seaIsp: p.seaIsp,
        extraArea: 0,
      })
      ring = separatorOf(n)
    } else if (p.slot === 'tank') {
      stage ??= {
        name: 'Core stage',
        full: 0,
        force: 0,
        isp: 0,
        dry: 0,
        fuel: 0,
        lift: 0,
        extraArea: 0,
        radiators: 0,
        length: 0,
      }
      stage.dry += p.dry
      stage.fuel += p.fuel
      stage.length += p.length
    }
    if (p.slot === 'tank' || p.slot === 'upper') {
      const host = required(p.slot === 'tank' ? stage : stack.at(-1), 'Missing stage')
      for (const [j, m] of n.sides.entries()) {
        if (m.slot === 'chute' || m.slot === 'separator') continue
        const a = partOf(m),
          k = m.copies
        if (a.slot === 'tank' || a.slot === 'boost') {
          const e = a.slot === 'tank' ? parts.engine[required(m.engine, 'Side tank needs an engine')] : a
          const mult = m.slot === 'tank' ? k : k / 2
          side = {
            name: m.slot === 'tank' ? 'Side engines' : 'Boosters',
            part: a.name,
            airStart: !!c.airStart,
            early: !!c.earlyCore,
            separator: separatorOf(m)?.name ?? null,
            dry: (a.dry + (e === a ? 0 : e.dry)) * mult + (separatorOf(m)?.dry ?? 0) * k,
            fuel: a.fuel * mult,
            full: a.fuel * mult,
            force: e.force * mult,
            isp: e.isp,
            seaIsp: e.seaIsp,
            copies: k,
          }
        } else if (a.slot === 'fins') {
          if (!stage) throw Error('Fins must attach to a tank')
          stage.dry += (a.dry * k) / 2
          stage.lift += (a.lift * k) / 2
        } else if (a.slot === 'utility') {
          host.dry += a.dry * k
          host.extraArea = (host.extraArea ?? 0) + a.area * k
          if (a.shape === 'rcs') {
            host.rcs ??= []
            for (let copy = 0; copy < k; copy++) {
              const angle = m.angle + (2 * Math.PI * copy) / k
              host.rcs.push({
                id: m.ids?.[copy] ?? mountId(i, j, copy),
                index: m.index,
                fuel: a.capacity,
                x: 1.35 * Math.sin(angle),
                y: base + mountHeight(p, m.at) - layout.height,
                z: 1.35 * Math.cos(angle),
              })
            }
          }
          if (a.cooling && stage) stage.radiators += a.cooling * k
        }
      }
    } else {
      if (!stage) throw Error('Engine needs a tank above')
      stage.dry += p.dry + (ring?.dry ?? 0)
      stage.separator = ring?.name ?? null
      ring = separatorOf(n)
      stage.force = p.force
      stage.isp = p.isp
      stage.seaIsp = p.seaIsp
      stack.push({ ...stage, node: i, part: p.name, split: !!n.split })
      stage = undefined
    }
  }
  // Impact can leave a tank with no engine below it. Keep its propellant
  // as stranded mass, with no thrust or usable delta-v.
  if (stage)
    stack.push({
      ...stage,
      node: spine(c).length,
      dry: stage.dry + (ring?.dry ?? 0),
      name: 'Damaged stage',
      part: 'Broken engine',
      force: 0,
      isp: 0,
    })
  stack[0].dry += capsuleMass(c)
  stack.reverse()
  if (side) stack.unshift(side)
  for (const s of stack) s.full = s.fuel
  const first = stack[side ? 1 : 0]
  first.fuel *= (c.fill ?? 100) / 100
  if (c.pipes?.length || layout.rows.some(({ n }) => n.fills || n.sides.some((m) => m.fills)))
    attachPipes(
      c,
      layout.rows.map((r) => r.n),
      stack,
      layout.rows.map((r) => r.rank),
    )
  return stack
}

// Shared physical coordinates for mesh construction, picking and canvas fallback.
export function geometry(c: Partial<Design>, count = Infinity) {
  const nodes = spine(c)
  let stage = 1
  const rows = nodes
    .map((n, i) => {
      const p = partOf(n)
      const rank = n.slot === 'pod' ? 0 : stage
      if (n.slot === 'upper' || n.slot === 'engine') stage++
      const size =
        p.slot === 'pod'
          ? p.probe
            ? 1.45 * p.length + 1.05
            : 2 + 1.67 * p.length
          : p.slot === 'upper'
            ? p.length + 0.27
            : p.slot === 'tank'
              ? p.length + 1.85
              : 1.2
      return { n, p, i, rank, size, base: 0, top: 0 }
    })
    .filter((r) => r.rank <= count)
  const bottom = rows.at(-1)
  let y = bottom?.p.slot === 'upper' ? 0.81 : count === 0 ? 0.2 : 0
  for (let k = rows.length - 1; k >= 0; k--) {
    const row = rows[k]
    row.base = y
    y += row.size
    row.top = y
  }
  return { rows, height: y || 10, sideRank: stage }
}

export function anchors(config: Partial<Design>, count = Infinity) {
  const { rows, sideRank } = geometry(config, count)
  return tankPorts(rows.map((r) => r.n)).flatMap((port) => {
    const { n, p, base, size, rank } = rows[port.i]
    if (port.j < 0) return [{ ...port, x: 0, y: base + size / 2, z: 0, rank }]
    const m = n.sides[port.j]
    if (count < sideRank || m.slot !== 'tank' || p.slot !== 'tank') return []
    const a = m.angle + (2 * Math.PI * port.copy) / m.copies
    const y = Math.max(0.06, base - 1.2 + (m.at - 0.5) * p.length) + 1.56 + parts.tank[m.index].length / 2
    return [{ ...port, x: 1.86 * Math.sin(a), y, z: 1.86 * Math.cos(a), rank: sideRank }]
  })
}

type Anchor = ReturnType<typeof anchors>[number]
export function pumpSpan(points: Anchor[], links: { from: number; to: number }[]) {
  return Math.max(
    0,
    ...links.map(({ from, to }) => {
      const a = points[from],
        b = points[to]
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    }),
  )
}

export const withinReach = (length: number) => length <= fuelPump.reach + 1e-9

// Keep older blueprints editable, but don't let a stack edit stretch a line beyond its reach.
export function exceedsReach(before: Design, after: Design) {
  if (!after.pipes?.length) return false
  const points = anchors(after)
  const previous = anchors(before)
  for (const { from, to } of after.pipes) {
    const span = (pins: Anchor[]) => {
      const i = pins.findIndex((p) => p.id === from),
        j = pins.findIndex((p) => p.id === to)
      return i < 0 || j < 0 ? 0 : pumpSpan(pins, [{ from: i, to: j }])
    }
    const length = span(points)
    if (withinReach(length)) continue
    const existing = before.pipes?.some(
      (p) => (p.from === from && p.to === to) || (p.to === from && p.from === to),
    )
    if (!existing || length > span(previous) + 1e-9) return true
  }
  return false
}

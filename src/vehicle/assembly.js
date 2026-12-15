// Axial parts run from nose to tail. Radial parts travel with their parent tank.
import { parts } from './catalog.js'

const axis = ['pod', 'upper', 'tank', 'engine']
const sideSlots = ['fins', 'boost', 'utility', 'tank']
export const partOf = (n) => parts[n.slot][n.index]
export const parallel = (s) => s?.airStart !== undefined
export const radial = (n) => n.slot === 'boost' || n.slot === 'tank'
export function spine(c) {
  if (c.nodes) return c.nodes
  return legacyJoints(
    axis
      .filter((k) => c[k] != null)
      .map((slot) => {
        const n = { slot, index: c[slot], sides: [] }
        if (slot === 'tank') {
          if (c.boost) n.sides.push({ slot: 'boost', index: c.boost, copies: 2, angle: Math.PI / 2, at: 0.5 })
          if (c.fins) n.sides.push({ slot: 'fins', index: c.fins, copies: 2, angle: Math.PI / 2, at: 0 })
          for (const m of c.mounts ?? []) n.sides.push({ ...m, slot: 'utility', copies: 1 })
        }
        return n
      }),
  )
}
// Only pre-separator blueprints have built-in, massless release joints.
export function legacyJoints(nodes) {
  for (const [i, n] of nodes.entries()) {
    if (['upper', 'engine'].includes(n.slot) && i < nodes.length - 1) n.separator ??= -1
    for (const m of n.sides.filter(radial)) m.separator ??= -1
  }
  return nodes
}
export const separatorOf = (n) => parts.separator[n?.separator]
function joint(index, side) {
  const p = parts.separator[index]
  return index === -1 || (Number.isInteger(index) && p && !!p.radial === side) ? { separator: index } : {}
}
export function mounts(nodes, side, allowOpen = false) {
  const points = []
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
const valid = (n, keys) => n && keys.includes(n.slot) && Number.isInteger(n.index) && !!parts[n.slot][n.index]
export function restoreSide(m) {
  if (valid(m, ['chute']))
    return {
      slot: 'chute',
      index: m.index,
      copies: parts.chute[m.index].radial ? (m.copies === 4 ? 4 : 2) : 1,
      ...(Number.isInteger(m.group) && m.group >= 0 && { group: m.group }),
      ...(Number.isInteger(m.offset) && m.offset > 0 && { offset: m.offset }),
    }
  if (!valid(m, sideSlots) || !Number.isFinite(m.at) || !Number.isFinite(m.angle)) return
  return {
    ...(radial(m) && joint(m.separator, true)),
    slot: m.slot,
    index: m.index,
    at: Math.max(0, Math.min(1, m.at)),
    angle: m.angle,
    copies: m.copies === 4 ? 4 : m.slot === 'utility' && m.copies !== 2 ? 1 : 2,
    ...(m.slot === 'tank'
      ? { engine: Number.isInteger(m.engine) && parts.engine[m.engine] ? m.engine : null }
      : {}),
  }
}
export function restoreNodes(input) {
  if (!Array.isArray(input) || input.length > 32) return []
  return input
    .filter((n) => valid(n, axis))
    .map(({ slot, index, sides, split, separator }) => ({
      ...(slot !== 'tank' && joint(separator, false)),
      ...(split === true && ['engine', 'upper'].includes(slot) && { split: true }),
      slot,
      index,
      sides: Array.isArray(sides)
        ? sides
            .slice(0, 16)
            .map(restoreSide)
            .filter(
              (m, i, all) =>
                m?.slot !== 'chute' ||
                all.findIndex((a) => a?.index === m.index && a?.slot === 'chute') === i,
            )
            .filter((m) => m && surfaceHost(slot, partOf(m)))
        : [],
    }))
}
// Preserve the scalar fields used by telemetry, paint, old saves and research.
export function compose(c, nodes) {
  const result = {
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
      } else if (m.slot !== 'tank' && m.slot !== 'chute') result[m.slot] = m.index
    }
  }
  return result
}
export function problem(c) {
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
  if (nodes.at(-1).separator != null) return 'Open separator joint'
  if (mounts(nodes, false).some(({ target: n }) => n.separator == null && n.slot !== 'pod'))
    return 'Needs inline separator'
  if (mounts(nodes, true).some(({ target: m }) => m.separator == null)) return 'Needs radial separator'
  return null
}
export function hardware(c) {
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
    .filter(Boolean)
}
export function removeSeparator(c, i, j) {
  const nodes = structuredClone(spine(c))
  const target = j == null ? nodes[i] : nodes[i].sides[j]
  delete target.separator
  return compose(c, nodes)
}
export function drop(c, i, j, engine = false) {
  const nodes = structuredClone(spine(c))
  if (!nodes[i]) return c
  if (j == null) nodes.splice(i, 1)
  else if (engine) nodes[i].sides[j].engine = null
  else nodes[i].sides.splice(j, 1)
  return compose(c, nodes)
}
export const surfaceHost = (slot, p) =>
  p.slot === 'chute'
    ? slot === 'pod'
    : slot === 'tank' ||
      (slot === 'upper' &&
        p.slot === 'utility' &&
        (p.shape === 'rcs' || !!p.torque || !!p.generation || !!p.battery))
export const mountHeight = (p, at) => (p.slot === 'upper' ? 0.18 : 1.23) + p.length * at
export const mountId = (i, j, k) => i + '-' + j + '-' + k

export function quickPoint(c, p, angle = 0) {
  const nodes = spine(c)
  const i = nodes.findLastIndex((n) => n.slot === p.slot)
  if (p.slot === 'separator') {
    const points = mounts(nodes, p.radial).reverse()
    return (
      points.find(({ target }) => target.separator == null && target.slot !== 'pod') ??
      points.find(({ target }) => target.separator == null) ??
      points.find(({ target }) => target.separator !== p.index) ??
      (!p.radial ? mounts(nodes, false, true).find(({ target }) => target.separator == null) : undefined)
    )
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
export function place(c, p, point, mode = 1, moving) {
  if (!point) return
  const nodes = structuredClone(spine(c))
  const { slot, index } = p
  if (slot === 'separator') {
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
    if (!axis.includes(slot) || nodes.length >= 32) return
    if (slot === 'pod' && (point.insert !== 0 || nodes.some((n) => n.slot === 'pod'))) return
    if (slot !== 'pod' && point.insert === 0 && nodes[0]?.slot === 'pod') return
    nodes.splice(point.insert, 0, moving ?? { slot, index, sides: [] })
  } else {
    const n = nodes[point.host]
    if (slot === 'chute') {
      if (n?.slot !== 'pod' || n.sides.some((m) => m.index === index)) return
      n.sides.push(moving ?? { slot, index, copies: p.radial ? (mode === 4 ? 4 : 2) : 1 })
      return compose(c, nodes)
    }
    if (!surfaceHost(n?.slot, p)) return
    if (point.branch != null) {
      const m = n.sides[point.branch]
      if (slot !== 'engine' || m?.slot !== 'tank') return
      m.engine = index
    } else {
      if (!sideSlots.includes(slot)) return
      const previous = moving ?? n.sides.find((m) => m.slot === slot)
      if (slot === 'boost' || slot === 'fins') n.sides = n.sides.filter((m) => m.slot !== slot)
      if ((slot === 'boost' || slot === 'fins') && !index) return compose(c, nodes)
      if (n.sides.length >= 16) return
      const copies = mode === 4 ? 4 : slot === 'utility' && mode === 1 ? 1 : 2
      const m = { slot, index, angle: point.angle, at: point.at, copies }
      if (radial(m) && previous?.separator != null) m.separator = previous.separator
      if (slot === 'tank') m.engine = moving?.engine ?? null
      if (
        radial(m) &&
        (nodes.some((t) => t.sides.some(radial)) ||
          nodes.slice(point.host + 1, -1).some((t) => ['engine', 'upper'].includes(t.slot)))
      )
        return
      if (slot === 'utility') {
        for (const existing of n.sides.filter((a) => a.slot === 'utility')) {
          for (let i = 0; i < Math.max(copies, existing.copies); i++) {
            const diff = m.angle - existing.angle + (i * 2 * Math.PI) / Math.max(copies, existing.copies)
            if (Math.hypot(2 * Math.sin(diff / 2), (m.at - existing.at) * partOf(n).length) < 0.71) return
          }
        }
      }
      n.sides.push(m)
    }
  }
  return compose(c, nodes)
}

export const parachutes = (c) =>
  spine(c)
    .find((n) => n.slot === 'pod')
    ?.sides.filter((m) => m.slot === 'chute') ?? []
export const parachute = (c) => parachutes(c)[0]
export const capsuleMass = (c) =>
  parts.pod[c.pod].dry + parachutes(c).reduce((kg, m) => kg + partOf(m).dry * m.copies, 0)

export function compile(c) {
  const stack = []
  let stage, side, ring
  const layout = geometry(c)
  for (const { n, p, i, base } of layout.rows) {
    if (n.slot === 'pod') {
      ring = separatorOf(n)
      continue
    }
    if (n.slot === 'upper') {
      stack.push({
        node: i,
        part: p.name,
        split: !!n.split,
        separator: ring?.name ?? null,
        name: 'Orbital stage',
        dry: p.dry + (ring?.dry ?? 0),
        fuel: p.fuel,
        force: p.force,
        isp: p.isp,
        seaIsp: p.seaIsp,
        extraArea: 0,
      })
      ring = separatorOf(n)
    } else if (n.slot === 'tank') {
      stage ??= { name: 'Core stage', dry: 0, fuel: 0, lift: 0, extraArea: 0, radiators: 0, length: 0 }
      stage.dry += p.dry
      stage.fuel += p.fuel
      stage.length += p.length
    }
    if (n.slot === 'tank' || n.slot === 'upper') {
      const host = n.slot === 'tank' ? stage : stack.at(-1)
      for (const [j, m] of n.sides.entries()) {
        const a = partOf(m),
          k = m.copies
        if (radial(m)) {
          const e = m.slot === 'tank' ? parts.engine[m.engine] : a
          const mult = m.slot === 'tank' ? k : k / 2
          side = {
            name: m.slot === 'tank' ? 'Side engines' : 'Boosters',
            part: a.name,
            airStart: !!c.airStart,
            early: !!c.earlyCore,
            separator: separatorOf(m)?.name ?? null,
            dry: (a.dry + (e === a ? 0 : e.dry)) * mult + (separatorOf(m)?.dry ?? 0) * k,
            fuel: a.fuel * mult,
            force: e.force * mult,
            isp: e.isp,
            seaIsp: e.seaIsp,
            copies: k,
          }
        } else if (m.slot === 'fins') {
          stage.dry += (a.dry * k) / 2
          stage.lift += (a.lift * k) / 2
        } else {
          host.dry += a.dry * k
          host.extraArea += a.area * k
          if (a.shape === 'rcs') {
            host.rcs ??= []
            for (let copy = 0; copy < k; copy++) {
              const angle = m.angle + (2 * Math.PI * copy) / k
              host.rcs.push({
                id: mountId(i, j, copy),
                index: m.index,
                fuel: a.capacity,
                x: 1.35 * Math.sin(angle),
                y: base + mountHeight(p, m.at) - layout.height,
                z: 1.35 * Math.cos(angle),
              })
            }
          }
          if (a.id === 'utility-radiator') stage.radiators += k
        }
      }
    } else {
      stage.dry += p.dry + (ring?.dry ?? 0)
      stage.separator = ring?.name ?? null
      ring = separatorOf(n)
      stage.force = p.force
      stage.isp = p.isp
      stage.seaIsp = p.seaIsp
      stack.push({ ...stage, node: i, part: p.name, split: !!n.split })
      stage = null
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
  return stack
}

// Shared physical coordinates for mesh construction, picking and canvas fallback.
export function geometry(c, count = Infinity) {
  const nodes = spine(c)
  let stage = 1
  const rows = nodes
    .map((n, i) => {
      const p = partOf(n)
      const rank = n.slot === 'pod' ? 0 : stage
      if (n.slot === 'upper' || n.slot === 'engine') stage++
      const size =
        n.slot === 'pod'
          ? [1, 3, 6].includes(n.index)
            ? 1.45 * p.length + 1.05
            : 2 + 1.67 * p.length
          : n.slot === 'upper'
            ? p.length + 0.27
            : n.slot === 'tank'
              ? p.length + 1.85
              : 1.2
      return { n, p, i, rank, size }
    })
    .filter((r) => r.rank <= count)
  const bottom = rows.at(-1)
  let y = bottom?.n.slot === 'upper' ? 0.81 : count === 0 ? 0.2 : 0
  for (let k = rows.length - 1; k >= 0; k--) {
    const row = rows[k]
    row.base = y
    y += row.size
    row.top = y
  }
  return { rows, height: y || 10, sideRank: stage }
}

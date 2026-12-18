import type { Slot, Part, Design, StackNode, Assembly, Side } from './parts.ts'
import type { Point } from './assembly.ts'
import type { DragSource } from './loose.ts'
import { parts } from './catalog.ts'

export interface MountPreview {
  linked?: number
  draft: Assembly
  host: number
  branch: number
  mount: Side
  replace?: number
}

export function snapAngle(angle: number, degrees: number) {
  if (!degrees) return angle
  const step = (Math.PI * degrees) / 180
  return Math.round(angle / step) * step
}

export interface PickResult {
  cylinder?: { axis: number; radius: number; start: number; length: number }
  node: number
  slot: Slot
  sideIndex?: number
  branchEngine?: boolean
  angle?: number
  at?: number
}
type XY = { x: number; y: number }
export interface Socket extends XY {
  point: Point
  label: string
  jointY?: number
  dot?: HTMLElement
  follow?: (mount: Side) => XY
}
interface Bounds extends XY {
  width: number
  height: number
}
interface Workshop {
  config: Design
  camera: { azimuth: number }
  bay?: (XY & { unit: number; sides?: (PickResult & Bounds)[] }) | null
  dragSource?: DragSource | null
}
interface Projector {
  project(x: number, y: number, z: number): XY | null | undefined
}
interface Picker {
  pick(x: number, y: number): PickResult | undefined | null
}
import { lift, looseNode } from './loose.ts'
import {
  transitions,
  axial,
  mounts,
  compose,
  geometry,
  place,
  partOf,
  radial,
  surfaceHost,
  radialBody,
  mountHeight,
  mountFrame,
} from './assembly.ts'

// The remaining sockets keep their original world positions while the
// selected branch is lifted. Never offer a joint on the branch itself.
export function sockets(
  s: Workshop,
  part: Part,
  view?: Projector | null,
  source?: DragSource | null,
): Socket[] {
  if (!s.bay) return []
  const { x, y, unit } = s.bay
  const layout = geometry(s.config)
  const height = layout.height
  const rows = source?.i != null && source.j == null ? layout.rows.slice(0, source.i) : layout.rows
  if (source?.i === 0 && source.j == null) return []
  const project = (a: number, b: number, d = 0) =>
    view?.project(a, b, d) ?? {
      x: x + unit * (a * Math.cos(s.camera.azimuth) - d * Math.sin(s.camera.azimuth)),
      y: y + (height / 2 - b) * unit,
    }
  const targets: Socket[] = []
  const add = (position: XY, point: Point, label: string, jointY?: number) =>
    targets.push({ ...position, point, label, jointY })
  const { slot } = part
  const occupied = rows.some(({ n, i }) =>
    n.sides.some(
      (m, j) =>
        (radial(m) || m.slot === 'separator') && !(source?.i === i && source.j === j && !source.engine),
    ),
  )
  const lowest = (i: number) => !rows.slice(i + 1, -1).some((r) => r.n.slot === 'engine')
  if (slot === 'separator') {
    if (part.radial && !occupied) {
      for (const { i, p, base } of rows) {
        if (p.slot !== 'tank' || !lowest(i)) continue
        for (const dir of [-1, 1]) {
          const angle = s.camera.azimuth + (dir * Math.PI) / 2
          add(
            project(
              (p.diameter / 2 + 0.06) * Math.sin(angle),
              base + mountHeight(p, 0.5),
              (p.diameter / 2 + 0.06) * Math.cos(angle),
            ),
            { host: i, at: 0.5, angle },
            'Radial mount',
          )
        }
      }
    }
    for (const { host, branch, target } of mounts(
      rows.map((r) => r.n),
      part.radial,
      true,
    )) {
      const row = rows[host]
      const point = { host, branch }
      if (branch == null) {
        const lower = rows[host + 1]?.p
        const steps = part.tapered && lower ? transitions(lower.diameter, row.p.diameter) : []
        const label = steps.length
          ? [lower.diameter, ...steps.map((s) => s.to)].join(' → ') +
            ' m · +' +
            Number(steps.reduce((h, s) => h + s.height, 0).toFixed(2)) +
            ' m'
          : 'Inline joint'
        add(project(0, row.base), point, label)
      } else if (row.p.slot === 'tank')
        for (let k = 0; k < target.copies; k++) {
          const a = target.angle + (2 * Math.PI * k) / target.copies
          add(
            project(
              (row.p.diameter / 2 + 0.16) * Math.sin(a),
              row.base + mountHeight(row.p, target.at),
              (row.p.diameter / 2 + 0.16) * Math.cos(a),
            ),
            point,
            'Radial joint',
          )
        }
    }
    return targets
  }
  if (slot === 'chute' && rows[0]?.n.slot === 'pod') {
    if (part.radial) {
      for (const x of [-1, 1])
        add(project((x * rows[0].p.diameter) / 2, rows[0].base + 1), { host: 0 }, 'Radial mount')
    } else {
      const pod = rows[0]
      const seat =
        pod.p.id === 'pod-pioneer'
          ? 0.4
          : pod.n.sides.some(
                (m) => m.slot === 'chute' && !parts.chute[m.index].radial && !parts.chute[m.index].drogue,
              )
            ? 0.295
            : 0
      add(
        project(0, pod.top - (part.drogue ? 0.9 : seat)),
        { host: 0 },
        part.drogue ? 'Pod mount' : 'Parachute mount',
      )
    }
  }
  const bottom = rows.at(-1)
  if (axial(slot) && bottom) {
    for (const { n, top, i } of rows) {
      if ((slot === 'pod' && i !== 0) || n.slot === 'pod') continue
      if (slot === 'engine' && (rows[i - 1]?.n.slot !== 'tank' || n.slot === 'engine')) continue
      add(project(0, top), { insert: i }, i ? 'Insert' : 'Attach above', top)
    }
    if (slot !== 'pod' && (slot !== 'engine' || bottom.n.slot === 'tank'))
      add(project(0, bottom.base), { insert: rows.length }, 'Attach below', bottom.base)
    if (!source)
      for (const { n, top, base, i } of rows) {
        if (n.slot === slot) add(project(0, (top + base) / 2), { replace: i }, 'Replace ' + partOf(n).name)
      }
  }
  for (const { n, i, p, base } of rows) {
    if (!surfaceHost(n.slot, part) || !('length' in p)) continue
    const mid = base + mountHeight(p, 0.5)
    if (
      (slot === 'tank' || (slot === 'boost' && part.index)) &&
      !source?.tail?.length &&
      !source?.part?.sides?.length &&
      lowest(i)
    ) {
      for (const [branch, m] of n.sides.entries()) {
        if (m.slot !== 'separator') continue
        for (let k = 0; k < m.copies; k++) {
          const a = m.angle + (2 * Math.PI * k) / m.copies
          add(
            project(
              (p.diameter / 2 + 0.06) * Math.sin(a),
              base + mountHeight(p, m.at),
              (p.diameter / 2 + 0.06) * Math.cos(a),
            ),
            { host: i, branch },
            'Radial separator',
          )
        }
      }
    }
    const angle = s.camera.azimuth + Math.PI / 2
    if (slot === 'tank' && !source?.tail?.length && lowest(i) && !occupied && !source?.part?.sides?.length) {
      for (const dir of [-1, 1])
        add(
          project(
            dir * ((p.diameter + part.diameter) / 2 + 0.08) * Math.sin(angle),
            mid,
            dir * ((p.diameter + part.diameter) / 2 + 0.08) * Math.cos(angle),
          ),
          { host: i, at: 0.5, angle: s.camera.azimuth + (dir * Math.PI) / 2 },
          'Side tanks',
        )
    }
    if (slot === 'engine' || slot === 'utility' || slot === 'fins')
      for (const [j, m] of n.sides.entries()) {
        if (!radial(m) || (slot === 'engine' && m.slot !== 'tank')) continue
        const body = radialBody(p, base, m)
        for (let k = 0; k < m.copies; k++) {
          const a = m.angle + (2 * Math.PI * k) / m.copies
          const at = slot === 'fins' ? 0.06 : 0.5
          const motor = slot === 'engine'
          if (motor) {
            add(
              project(body.distance * Math.sin(a), body.bottom + 0.69, body.distance * Math.cos(a)),
              { host: i, branch: j },
              'Side engines',
            )
            continue
          }
          const r = body.distance + body.radius
          const start = project(r * Math.sin(a), body.start + at * body.length, r * Math.cos(a))
          targets.push({
            ...start,
            point: { host: i, onRadial: true, angle: 0, at },
            label: m.slot === 'tank' ? 'Side tank' : 'Booster',
            follow(mount) {
              if (mount.slot === 'chute') return start
              const f = mountFrame(n, base, mount, k)
              return project(f.x + f.radius * Math.sin(f.angle), f.y, f.z + f.radius * Math.cos(f.angle))
            },
          })
        }
      }
    if (
      ['boost', 'fins', 'utility'].includes(slot) &&
      (slot !== 'boost' || (lowest(i) && !n.sides.some((m) => m.slot === 'separator')))
    ) {
      const at = slot === 'fins' ? 0.06 : 0.5
      for (const dir of [-1, 1])
        add(
          project(
            dir * (p.diameter / 2 + 0.19) * Math.sin(angle),
            base + mountHeight(p, at),
            dir * (p.diameter / 2 + 0.19) * Math.cos(angle),
          ),
          { host: i, at, angle: s.camera.azimuth + (dir * Math.PI) / 2 },
          slot === 'utility' ? 'Surface' : 'Radial mount',
        )
    }
  }
  return targets
}
export function assembleAt(
  c: Design,
  p: Part,
  point: Point | undefined,
  mode: number,
  source?: DragSource | null,
) {
  if (!point) return
  let moving
  if (source) {
    moving = looseNode(p, source)
    // A parked part has no live pipes. Its old port number may have been
    // assigned to another tank since it left the vehicle.
    if (source.loose && moving) {
      const detached = structuredClone([moving, ...(source.tail ?? [])])
      for (const node of detached) {
        delete node.tankId
        for (const side of node.sides ?? []) delete side.tankId
      }
      moving = detached[0]
      source = { ...source, tail: detached.slice(1).filter((n): n is StackNode => !!n.sides) }
    }
    c = lift(c, source)
    if (source.tail?.length) {
      if (point.insert == null) return
      const next = place(c, p, point, mode, moving)
      if (!next || next.nodes.length + source.tail.length > 32) return
      const nodes = next.nodes.slice()
      nodes.splice(point.insert + 1, 0, ...source.tail)
      return compose(c, nodes)
    }
    if (moving?.slot === 'tank' && point.insert != null && !moving.sides) {
      // Promote a mirrored side tank to the centreline, preserving its engine.
      const next = place(c, p, point, mode)
      if (!next) return
      if (moving.fills) next.nodes[point.insert].fills = [moving.fills[0]]
      for (const m of source.children ?? []) {
        if (m.slot === 'chute') continue
        const child = { ...m, angle: moving.angle + m.angle, copies: m.slot === 'fins' ? 2 : 1 }
        delete child.onRadial
        next.nodes[point.insert].sides.push(child)
      }
      const promoted = compose(next, next.nodes)
      return moving.engine == null
        ? promoted
        : place(promoted, parts.engine[moving.engine], { insert: point.insert + 1 })
    }
  }
  return place(c, p, point, moving?.copies ?? mode, moving, source?.children)
}
export function pickFigure<T extends Bounds>(figures: T[] | undefined, p: XY) {
  return figures?.findLast((f) => Math.abs(f.x - p.x) <= f.width / 2 && Math.abs(f.y - p.y) <= f.height / 2)
}
export function pickPart(s: Workshop, p: XY, view?: Picker | null): PickResult | undefined | null {
  if (view) return view.pick(p.x, p.y)
  if (!s.bay) return
  const side = pickFigure(s.bay.sides, p)
  if (side?.cylinder) {
    const { axis, radius, start, length } = side.cylinder
    return {
      ...side,
      angle: Math.asin(Math.min(1, Math.max(-1, (p.x - side.x) / radius))) - axis,
      at: Math.min(0.94, Math.max(0.06, (start - p.y) / length)),
    }
  }
  if (side) return side
  const { x, y, unit } = s.bay
  const { height, rows } = geometry(s.config)
  const local = height / 2 - (p.y - y) / unit
  const joint = rows.find((r) => r.rise && local > r.top && local < r.top + r.rise)
  if (joint && Math.abs(p.x - x) <= (unit * Math.max(joint.p.diameter, rows[joint.i - 1].p.diameter)) / 2)
    return { node: joint.i - 1, slot: 'separator' }
  const row = rows.find((r) => local <= r.top && local >= r.base)
  if (
    !row ||
    Math.abs(p.x - x) > unit * (row.p.diameter / 2 + 0.11) ||
    (s.dragSource?.j == null && s.dragSource?.i != null && row.i >= s.dragSource.i)
  )
    return
  return {
    node: row.i,
    slot: row.n.slot,
    angle: s.camera.azimuth + Math.asin(Math.max(-1, Math.min(1, (p.x - x) / ((unit * row.p.diameter) / 2)))),
    at:
      'length' in row.p
        ? Math.min(0.93, Math.max(0.07, (local - row.base - mountHeight(row.p, 0)) / row.p.length))
        : undefined,
  }
}

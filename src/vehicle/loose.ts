import type { Design, Part, Side, StackNode } from './parts.ts'
import { list, record, finite } from '../validation.ts'
import { required } from '../required.ts'
export interface Loose {
  // Hangar coordinates in metres. The bay fractions provide a fallback
  // for parked sections without a position.
  position?: { x: number; y: number; z: number }
  x: number
  y: number
  node: StackNode | Side
  tail?: StackNode[]
  children?: Side[]
}
export interface DragSource {
  i?: number
  j?: number
  engine?: boolean
  loose?: Loose
  part: StackNode | Side
  tail?: StackNode[]
  children?: Side[]
}
import { parts } from './catalog.ts'
import {
  radial,
  geometry,
  separatorOf,
  compose,
  drop,
  partOf,
  restoreNodes,
  restoreSide,
  spine,
} from './assembly.ts'

// Height sets the camera distance and floor. The stack's nose is a
// fixed point (x, top, z) in hangar metres, independent of the view.
export interface BayFrame {
  height: number
  top: number
  x: number
  z: number
}

export function centeredFrame(config: Design): BayFrame {
  const height = spine(config).length ? geometry(config).height : 9
  return { height, top: height / 2, x: 0, z: 0 }
}

// For edits at the nose the rest of the stack stays below the same joint.
export function editTop(frame: BayFrame, before: Design, after: Design): BayFrame {
  return { ...frame, top: frame.top + geometry(after).height - geometry(before).height }
}

// A stack is rooted at the nose. Lifting a joint takes all its descendants,
// including mounted groups and the engines on those groups.
export function looseNode(
  part: Part,
  source?: DragSource | null,
  symmetry?: number,
): StackNode | Side | undefined {
  if (source && !source.engine) return source.part
  const { slot, index } = part
  if (
    (slot === 'separator' && part.radial) ||
    slot === 'fins' ||
    slot === 'boost' ||
    slot === 'utility' ||
    slot === 'chute'
  )
    return required(
      restoreSide({ slot, index, at: 0.5, angle: 0, copies: symmetry }),
      'Invalid radial hardware',
    )
  if (slot === 'separator') return
  return { slot, index, sides: [] }
}

export function canPark(part: Part) {
  return (
    (part.slot !== 'separator' || !!part.radial) && !(['boost', 'fins'].includes(part.slot) && !part.index)
  )
}

export function restoreLoose(items: unknown, level: number): Loose[] {
  if (!list(items)) return []
  const result: Loose[] = []
  for (const item of items) {
    if (!record(item)) continue
    const { node, x, y } = item
    if (!record(node) || !finite(x) || !finite(y) || x < 0 || x > 1 || y < 0 || y > 1) continue
    const clean = node.copies != null ? restoreSide(node) : restoreNodes([node])[0]
    if (!clean || !canPark(partOf(clean))) continue
    const tail = clean.sides ? restoreNodes(item.tail) : []
    if (tail.length >= 32 || tail.some((n) => n.slot === 'pod')) continue
    const children =
      !clean.sides && radial(clean) && list(item.children)
        ? item.children
            .slice(0, 15)
            .map(restoreSide)
            .filter((m): m is Side => !!m?.onRadial)
        : []
    const hardware = [clean, ...tail, ...children].flatMap((n) => [n, ...(n.sides ?? [])])
    if (
      hardware.some(
        (n) =>
          partOf(n).tier > level ||
          (separatorOf(n)?.tier ?? 0) > level ||
          ('engine' in n && n.engine != null && parts.engine[n.engine].tier > level),
      )
    )
      continue
    const loose: Loose = { node: clean, ...(tail.length ? { tail } : {}), x, y }
    if (children.length) loose.children = children
    const p = item.position
    if (record(p) && finite(p.x) && finite(p.y) && finite(p.z)) loose.position = { x: p.x, y: p.y, z: p.z }
    result.push(loose)
  }
  return result
}

export function lift(config: Design, source?: DragSource | null) {
  if (source?.i == null) return config
  if (source.j == null) return compose(config, spine(config).slice(0, source.i))
  return drop(config, source.i, source.j, source.engine)
}

export function stackSource(config: Design, i: number) {
  const nodes = spine(config)
  return { i, part: nodes[i], tail: nodes.slice(i + 1) }
}

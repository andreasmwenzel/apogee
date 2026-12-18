import { restorePipes, type Pipe } from './plumbing.ts'
import type { AxialSlot, SurfaceSlot, Part } from './catalog.ts'
import type { Point } from './assembly.ts'
import { record, list, integer, finite } from '../validation.ts'
export type { Part, Slot, AxialSlot, SurfaceSlot } from './catalog.ts'
export { isSlot } from './catalog.ts'
import { legacyJoints, compose, place, quickPoint, restoreNodes, problem, spine } from './assembly.ts'
import { parts, catalogue, defaults, defaultPaint, type Primary } from './catalog.ts'
import { maxStageGroups } from './staging.ts'
export { parts, catalogue, defaults, starter, available, paints, paintNames, groups } from './catalog.ts'

const legacySlots = ['pod', 'tank', 'engine'] as const
export function emptyDesign(color?: Primary | null): Design {
  const paint = defaultPaint(color)
  return { pod: null, upper: null, tank: null, engine: null, boost: 0, fins: 0, paint, mounts: [] }
}
export const crewed = (config: Pick<Design, 'pod'>) => config.pod != null && !parts.pod[config.pod]?.probe
export const complete = (c: Design | undefined | null): boolean =>
  !!c && spine(c).every((n) => Number.isInteger(n.index) && parts[n.slot]?.[n.index]) && !problem(c)
export interface Mount {
  index: number
  angle: number
  at: number
}
interface SideMount {
  // One accessory per copy of this node's radial propulsion group.
  // Its angle and height are local to the side body.
  onRadial?: boolean
  radialCopy?: number // surviving individual after a fin failure
  tankId?: number
  fills?: number[]
  ids?: string[]
  index: number
  separator?: number
  copies: number
  engine?: number | null
  sides?: never
}
export type Surface = SideMount & Mount & { slot: SurfaceSlot }
export type Canopy = SideMount & { slot: 'chute'; group?: number; offset?: number }
export type Side = Surface | Canopy
export interface StackNode {
  tankId?: number
  fills?: number[]
  slot: AxialSlot
  index: number
  sides: Side[]
  separator?: number
  split?: boolean
  copies?: never
  engine?: never
}
export interface Design {
  pipes?: Pipe[]
  pod: number | null
  // Stock templates expand this pair into two ordinary nodes in spine().
  upper: { tank: number; engine: number } | null
  tank: number | null
  engine: number | null
  boost: number
  fins: number
  paint: number
  mounts: Mount[]
  nodes?: StackNode[]
  fill?: number
  airStart?: boolean
  earlyCore?: boolean
  joints?: boolean
  stageOrder?: string[][]
  target?: number
}
export type Assembly = Design & { nodes: StackNode[] }
const validGroup = (row: unknown): row is string[] =>
  list(row) && row.length <= 70 && row.every((id) => typeof id === 'string' && /^[dic]\d{1,2}$/.test(id))
function validMount(m: unknown): m is Mount {
  return (
    record(m) &&
    integer(m.index) &&
    !!parts.utility[m.index] &&
    finite(m.angle) &&
    finite(m.at) &&
    m.at >= 0 &&
    m.at <= 1
  )
}
export function design(data: unknown = {}): Design {
  const input = record(data) ? data : {}
  const c: Design = { ...defaults }
  if (
    list(input.stageOrder) &&
    input.stageOrder.length <= maxStageGroups &&
    input.stageOrder.every(validGroup)
  )
    c.stageOrder = input.stageOrder.map((row) => [...row])
  if (input.fill === 50 || input.fill === 75) c.fill = input.fill
  if (input.airStart === true) {
    c.airStart = true
    if (input.earlyCore === true) c.earlyCore = true
  }
  if (input.target === 1.5 || input.target === 2) c.target = input.target
  for (const slot of [...legacySlots, 'boost', 'fins', 'paint'] as const) {
    const index = input[slot]
    if (integer(index) && catalogue[slot][index]) c[slot] = index
  }
  const upper = input.upper
  if (
    record(upper) &&
    integer(upper.tank) &&
    parts.tank[upper.tank] &&
    integer(upper.engine) &&
    parts.engine[upper.engine]
  )
    c.upper = { tank: upper.tank, engine: upper.engine }
  else if (upper !== undefined) c.upper = null
  // Old flight checkpoints omit some slots. Explicit nulls belong to unfinished drafts.
  for (const slot of legacySlots) if (input[slot] === null) c[slot] = null
  c.mounts = (list(input.mounts) ? input.mounts : [])
    .filter(validMount)
    .slice(0, 12)
    .map(({ index, angle, at }) => ({ index, angle, at }))
  if (!input.nodes) return c
  const nodes = restoreNodes(input.nodes)
  const pipes = restorePipes(nodes, input.pipes)
  if (pipes.length) c.pipes = pipes
  return compose(c, input.joints ? nodes : legacyJoints(nodes))
}

// A launch command must not get stock replacements for missing or invalid hardware.
export function launchDesign(input: unknown) {
  if (!record(input)) return
  const config = design({ ...emptyDesign(), ...input })
  if (input.nodes != null) {
    if (!list(input.nodes) || config.nodes?.length !== input.nodes.length) return
  } else {
    if (input.upper != null && !config.upper) return
    for (const slot of legacySlots) {
      if (config[slot] !== (input[slot] ?? null)) return
    }
  }
  return complete(config) ? config : undefined
}

export function install(config: Design, part: Part, point?: Point) {
  if (part.slot === 'utility') {
    if (!point) return
    return place(config, part, { ...point, host: spine(config).findLastIndex((n) => n.slot === 'tank') })
  }
  return place(config, part, quickPoint(config, part))
}
export { build } from './staging.ts'

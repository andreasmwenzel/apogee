import type { Definition, Part, Slot } from './catalog/types.ts'
export {
  groups,
  isSlot,
  type Part,
  type Slot,
  type AxialSlot,
  type SurfaceSlot,
  type Motor,
} from './catalog/types.ts'
export { fuelPump } from './catalog/connections.ts'
import { pod } from './catalog/command.ts'
import { tank } from './catalog/tanks.ts'
import { engine } from './catalog/engines.ts'
import { boost } from './catalog/boosters.ts'
import { fins } from './catalog/aerodynamics.ts'
import { upper } from './catalog/orbital.ts'
import { separator } from './catalog/separators.ts'
import { chute } from './catalog/parachutes.ts'
import { utility } from './catalog/utilities.ts'
export const defaults = { pod: 0, tank: 1, engine: 1, boost: 1, fins: 1, upper: 0, paint: 0, mounts: [] }
export const paintNames = ['Solar orange', 'Blue', 'Red', 'Graphite', 'Green', 'Violet', 'Gold', 'Polar']
export const paints = ['#ff6224', '#0000ff', '#ff0000', '#29354b', '#00ff00', '#8c67ef', '#ffa916', '#e1eaf6']
// Paint indexes are part of a design. Unlock order can vary without reindexing saves.
export const systemPaint = { blue: 1, red: 2, green: 4 }
export type Primary = keyof typeof systemPaint
export function defaultPaint(color: Primary | null | undefined) {
  return color ? systemPaint[color] : defaults.paint
}
const unlockOrder = [systemPaint.blue, systemPaint.red, systemPaint.green, 3, 7, 5, 6]
export function paintTier(index: number, primary?: Primary | null) {
  const first = systemPaint[primary ?? 'blue']
  if (index === 0 || index === first) return 1
  const position = unlockOrder.indexOf(index)
  if (position < 0) return Infinity
  return position + (position < unlockOrder.indexOf(first) ? 2 : 1)
}

export const starter = { ...defaults, tank: 8, engine: 9, boost: 0, upper: 7 }
// Ground-relative contact speed in m/s, before any suspension travel.
const impactSpeed = {
  pod: 14,
  tank: 6,
  engine: 7,
  upper: 7,
  separator: 9,
  boost: 7,
  fins: 6,
  utility: 5,
  chute: 6,
}

function category<K extends Slot>(slot: K, list: Definition<K>[]) {
  return list.map((p, index) => ({
    ...p,
    slot,
    index,
    impact: 'probe' in p && p.probe ? 12 : impactSpeed[slot],
  }))
}
export const parts = {
  pod: category('pod', pod),
  tank: category('tank', tank),
  engine: category('engine', engine),
  boost: category('boost', boost),
  fins: category('fins', fins),
  upper: category('upper', upper),
  separator: category('separator', separator),
  chute: category('chute', chute),
  utility: category('utility', utility),
} satisfies { [K in Slot]: Part<K>[] }
const nameOf = (p: Part) => p.name
export const catalogue = {
  pod: parts.pod.map(nameOf),
  tank: parts.tank.map(nameOf),
  engine: parts.engine.map(nameOf),
  boost: parts.boost.map(nameOf),
  fins: parts.fins.map(nameOf),
  upper: parts.upper.map(nameOf),
  paint: paintNames,
}
const inventory: Part[] = Object.values(parts).flat()
export const available = (tier = Infinity) => inventory.filter((p) => p.tier <= tier)
export const partsAtTier = (tier: number) => inventory.filter((p) => p.tier === tier)
export const partById = (id: string) => inventory.find((p) => p.id === id)

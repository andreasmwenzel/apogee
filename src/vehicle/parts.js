import { legacyJoints, compose, place, quickPoint, restoreNodes, problem, spine } from './assembly.js'
import { parts, catalogue, defaults } from './catalog.js'
import { maxStageGroups } from './staging.js'
export { parts, catalogue, defaults, starter, available, paints, paintNames, groups } from './catalog.js'

const legacySlots = ['pod', 'upper', 'tank', 'engine']
export function emptyDesign() {
  return { pod: null, upper: null, tank: null, engine: null, boost: 0, fins: 0, paint: 0, mounts: [] }
}
export const crewed = (config) => config.pod != null && ![1, 3, 6].includes(config.pod)
export const complete = (c) =>
  !!c && spine(c).every((n) => Number.isInteger(n.index) && parts[n.slot]?.[n.index]) && !problem(c)
export function design(input = {}) {
  const c = { ...defaults }
  if (
    Array.isArray(input.stageOrder) &&
    input.stageOrder.length <= maxStageGroups &&
    input.stageOrder.every(
      (row) =>
        Array.isArray(row) &&
        row.length <= 70 &&
        row.every((id) => typeof id === 'string' && /^[dic]\d{1,2}$/.test(id)),
    )
  )
    c.stageOrder = input.stageOrder.map((row) => [...row])
  if ([50, 75].includes(input.fill)) c.fill = input.fill
  if (input.airStart === true) {
    c.airStart = true
    if (input.earlyCore === true) c.earlyCore = true
  }
  if ([1.5, 2].includes(input.target)) c.target = input.target
  for (const [slot, options] of Object.entries(catalogue)) {
    if (Number.isInteger(input[slot]) && options[input[slot]]) c[slot] = input[slot]
  }
  // Old flight checkpoints omit some slots. Explicit nulls belong to unfinished drafts.
  for (const slot of legacySlots) if (input[slot] === null) c[slot] = null
  c.mounts = (Array.isArray(input.mounts) ? input.mounts : [])
    .filter(
      (m) =>
        m &&
        Number.isInteger(m.index) &&
        parts.utility[m.index] &&
        Number.isFinite(m.angle) &&
        Number.isFinite(m.at) &&
        m.at >= 0 &&
        m.at <= 1,
    )
    .slice(0, 12)
    .map(({ index, angle, at }) => ({ index, angle, at }))
  if (!input.nodes) return c
  const nodes = restoreNodes(input.nodes)
  return compose(c, input.joints ? nodes : legacyJoints(nodes))
}
export function install(config, part, point) {
  if (part.slot === 'utility') {
    if (!point) return
    return place(config, part, { ...point, host: spine(config).findLastIndex((n) => n.slot === 'tank') })
  }
  return place(config, part, quickPoint(config, part))
}
export { build } from './staging.js'

import { compile, compose, parallel, parachutes, partOf, spine } from './assembly.js'

export const maxStageGroups = 70

export function stageHardware(config) {
  const packs = parachutes(config)
  return {
    stageOrder: config.stageOrder,
    podSeparator: spine(config)[0]?.separator != null,
    parachute: !!packs.length,
    chutes: packs.map(({ index, copies, offset = 0, group }) => ({
      index,
      copies,
      offset,
      group: group ?? (index === 1 ? 0 : 1),
      deployed: false,
      open: 0,
      torn: false,
    })),
  }
}

// Rank counts the powered stages from the nose. Dropping a lower stage
// never renumbers a pending action, even with identical engines.
export const actionId = (a) =>
  a.kind === 'deploy' ? 'c' + a.pack : (a.kind === 'ignite' ? 'i' : 'd') + a.rank
export const sequenceKey = (groups) => groups.map((g) => g.map(actionId).join('+') || '-').join('/')

function propulsionGroups(f, preflight) {
  const stack = f.stages
  if (f.capsule || !stack.length) return []
  const groups = []
  const first = stack[0]
  if (preflight || first.waiting)
    groups.push([
      { kind: 'ignite', rank: stack.length, waiting: !!first.waiting, part: first.part ?? first.name },
    ])
  for (let i = 1; i < stack.length; i++) {
    const prev = stack[i - 1],
      next = stack[i],
      rank = stack.length - i
    const side = parallel(prev)
    const timing = side && !prev.airStart ? 0 : side && prev.early ? 1 : next.split ? 3 : 2
    const ignite = {
      kind: 'ignite',
      part: next.part ?? next.name,
      rank,
      index: i,
      timing,
      min: side ? (preflight ? 0 : 1) : 2,
    }
    const drop = { kind: 'drop', part: prev.part ?? prev.name, rank, separator: prev.separator, radial: side }
    const pending = !next.armed
    if (pending && timing === 0 && preflight) groups[0].push(ignite)
    if (pending && timing === 1) groups.push([ignite])
    groups.push([drop])
    if (pending && timing === 2) groups.at(-1).push(ignite)
    if (pending && timing === 3) groups.push([ignite])
  }
  if (f.podSeparator)
    groups.push([{ kind: 'drop', part: 'Capsule', rank: 0, separator: stack.at(-1).separator }])
  return groups
}

// Resolve stored IDs against the actual hardware. A high separation can
// remove several future actions at once. Retain each surviving group, even
// when only a chute remains in a group that previously included an engine.
function orderedGroups(f, groups, preflight) {
  if (!f.stageOrder) return groups
  const pending = new Map(groups.flat().map((a) => [actionId(a), a]))
  const ordered = []
  for (const keys of f.stageOrder) {
    const row = []
    for (const id of keys) {
      if (pending.has(id)) row.push(pending.get(id))
      pending.delete(id)
    }
    // Only intentional blanks survive. A row whose hardware has fired disappears.
    if (row.length || !keys.length) ordered.push(row)
  }
  // New propulsion layouts need a fresh default sequence. Newly fitted
  // packs can use their normal mount timing alongside the existing plan.
  if ([...pending.values()].some((a) => a.kind !== 'deploy')) return groups
  // The launch slot can be empty while editing. Only exposed engines can
  // occupy it. A changed stack must not inherit an obsolete launch plan.
  if (preflight) {
    const launch = ordered[0]
    if (!launch || launch.some((a) => !groups[0]?.includes(a))) return groups
    if (groups[0]?.some((a) => a.index != null && !launch.includes(a))) return groups
  }
  for (const group of groups) {
    const extra = group.filter((a) => pending.has(actionId(a)))
    if (!extra.length) continue
    const shared = ordered.find((row) => row.some((a) => group.includes(a)))
    if (shared) shared.push(...extra)
    else if (extra.some((a) => a.pack === 1) && ordered.at(-1)?.every((a) => a.kind === 'deploy'))
      ordered.splice(-1, 0, extra)
    else ordered.push(extra)
  }
  return ordered.some((row) => row.length) ? ordered : []
}

export function stageSequence(f, preflight = false) {
  let groups = propulsionGroups(f, preflight)
  // Offsets count only propulsion/separation groups from the end. Even
  // offsets occupy a gap, odd offsets share a group. Several canopy-only
  // groups can occupy the same gap and keep their order as earlier stages fire.
  const limit = Math.max(0, 2 * (groups.length - Number(preflight)))
  const pending = (f.chutes ?? [])
    .filter((p) => !p.deployed)
    .sort((a, b) => a.group - b.group || a.index - b.index)
  const gaps = new Map()
  for (const pack of pending) {
    const offset = Math.min(pack.offset, limit)
    const at = groups.length - Math.ceil(offset / 2)
    const part = partOf({ slot: 'chute', index: pack.index })
    const action = {
      kind: 'deploy',
      part: (pack.copies > 1 ? pack.copies + '× ' : '') + part.name,
      pack: pack.index,
      index: pack.index ? 'chute' + pack.index : 0,
    }
    if (offset % 2) groups[at].push(action)
    else {
      if (!gaps.has(at)) gaps.set(at, new Map())
      const gap = gaps.get(at)
      if (!gap.has(pack.group)) gap.set(pack.group, [])
      gap.get(pack.group).push(action)
    }
  }
  for (let i = groups.length; i >= 0; i--) if (gaps.has(i)) groups.splice(i, 0, ...gaps.get(i).values())
  groups = orderedGroups(f, groups, preflight)
  let attached = f.stages.length
  for (const [i, group] of groups.entries()) {
    const remaining = Math.min(attached, ...group.filter((a) => a.kind === 'drop').map((a) => a.rank))
    for (const a of group) {
      if (a.kind === 'drop') {
        if (a.rank >= attached) a.skipped = true
        else if (a.rank === remaining && attached - remaining > 1) a.releases = attached - remaining
      }
      if (a.kind === 'ignite') {
        if (a.rank > remaining) a.skipped = true
        else if (a.rank < remaining && !parallel(f.stages[f.stages.length - a.rank - 1])) a.covered = true
      }
      if (a.kind !== 'deploy') continue
      const joined = Number(group.length > 1)
      a.min = 0
      a.timing = 2 * (i - Number(preflight)) + joined
      a.max = 2 * (groups.length - 1 - Number(preflight) + joined)
      if (!a.max) delete a.timing
    }
    attached = remaining
  }
  return groups
}

// One edit describes a move against the exact pending sequence the pilot
// grabbed. A destination is a group to join or an insertion gap before it.
export function rearrange(groups, value, preflight = false) {
  const { from, id, to, join, insert, remove } = value
  if (insert != null) {
    if (
      !Number.isInteger(insert) ||
      insert < Number(preflight) ||
      insert > groups.length ||
      !groups.length ||
      groups.length >= maxStageGroups
    )
      return
    return groups.toSpliced(insert, 0, [])
  }
  if (remove != null) {
    if (!Number.isInteger(remove) || remove < Number(preflight) || groups[remove]?.length !== 0) return
    return groups.toSpliced(remove, 1)
  }
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    !groups[from] ||
    to < 0 ||
    to > groups.length ||
    (join && !groups[to])
  )
    return
  const moved = id == null ? groups[from] : groups[from].filter((a) => actionId(a) === id)
  if (!moved.length || (preflight && from === 0 && id == null)) return
  if (
    preflight &&
    to === 0 &&
    !(join && moved.every((a) => a.kind === 'ignite' && (a.index == null || a.min === 0)))
  )
    return
  const result = []
  for (let i = 0; i <= groups.length; i++) {
    if (!join && i === to) result.push([...moved])
    if (i === groups.length) break
    const row = groups[i].filter((a) => !moved.includes(a))
    if (join && i === to) row.push(...moved)
    if (preflight && i === 0) row.sort((a, b) => b.rank - a.rank)
    if (row.length || !groups[i].length || (preflight && i === 0)) result.push(row)
  }
  if (
    result.length > maxStageGroups ||
    (result.length === groups.length &&
      result.every((row, i) => row.length === groups[i].length && row.every((a) => groups[i].includes(a))))
  )
    return
  return result
}

function storeGroups(f, groups, preflight) {
  const ordered = groups.map((row) => row.filter((a) => a.kind !== 'deploy')).filter((row) => row.length)
  const first = f.stages[0]
  for (let i = 1; i < f.stages.length; i++) {
    const rank = f.stages.length - i
    const indexOf = (kind) => ordered.findIndex((row) => row.some((a) => a.kind === kind && a.rank === rank))
    const ignition = indexOf('ignite'),
      drop = indexOf('drop')
    if (ignition < 0) continue
    const side = i === 1 && parallel(first)
    if (side) {
      if (preflight) first.airStart = !groups[0].some((a) => a.rank === rank)
      first.early = first.airStart && ignition < drop
    }
    f.stages[i].split = ignition > drop
  }
  f.stageOrder = groups.map((row) => row.map(actionId))
  let offset = 0
  for (let i = groups.length - 1; i >= 0; i--) {
    const combined = groups[i].some((a) => a.kind !== 'deploy')
    for (const a of groups[i])
      if (a.kind === 'deploy') {
        const pack = f.chutes.find((p) => p.index === a.pack)
        pack.offset = offset + Number(combined)
        pack.group = i
      }
    if (combined) offset += 2
  }
}

function arrowMove(groups, value, preflight) {
  const action = groups.flat().find((a) => a.index === value.index && a.timing != null)
  if (!action || ![-1, 1].includes(value.direction)) return
  const timing = action.timing + value.direction
  if (timing < action.min || timing > (action.max ?? 3)) return
  const from = groups.findIndex((row) => row.includes(action))
  let to, join
  if (action.kind === 'deploy') {
    to = Math.floor(timing / 2) + Number(preflight)
    if (groups[from].length === 1 && to >= from) to++
    join = !!(timing % 2)
  } else {
    const drop = groups.findIndex((row) => row.some((a) => a.kind === 'drop' && a.rank === action.rank))
    to = timing === 0 ? 0 : drop + Number(timing === 3)
    join = timing === 0 || timing === 2
  }
  return rearrange(groups, { from, id: actionId(action), to, join }, preflight)
}

export function moveAction(f, value, preflight = false) {
  if (!value) return false
  const groups = stageSequence(f, preflight)
  const result =
    value.direction != null
      ? arrowMove(groups, value, preflight)
      : value.sequence === sequenceKey(groups) && rearrange(groups, value, preflight)
  if (!result) return false
  storeGroups(f, result, preflight)
  return true
}

// Resolve launch against the current hardware just as the editor does.
// The first motor may be delayed independently of a parallel core.
export function build(config) {
  const stages = compile(config)
  if (config.stageOrder && !config.stageOrder[0]?.includes('i' + stages.length)) {
    const [launch] = stageSequence({ stages, ...stageHardware(config) }, true)
    if (!launch?.some((a) => a.rank === stages.length)) stages[0].waiting = true
  }
  return stages
}

export function editStaging(config, value) {
  const plan = { stages: compile(config), ...stageHardware(config) }
  if (!moveAction(plan, value, true)) return config
  const c = compose(config, structuredClone(spine(config)))
  const first = plan.stages[0]
  if (parallel(first)) {
    if (first.airStart) c.airStart = true
    else delete c.airStart
    if (first.early) c.earlyCore = true
    else delete c.earlyCore
  }
  for (const pack of parachutes(c)) {
    const timing = plan.chutes.find((p) => p.index === pack.index)
    if (timing.offset) pack.offset = timing.offset
    else delete pack.offset
    pack.group = timing.group
  }
  c.stageOrder = plan.stageOrder
  for (const stage of plan.stages.slice(1)) {
    const target = c.nodes[stage.node]
    if (stage.split) target.split = true
    else delete target.split
  }
  return c
}

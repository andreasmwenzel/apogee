import { parts } from './catalog.js'
import { separatorOf, compose, drop, partOf, restoreNodes, restoreSide, spine } from './assembly.js'

// A stack is rooted at the nose. Lifting a joint takes all its descendants,
// including mounted groups and the engines on those groups.
export function looseNode(part, source, symmetry) {
  if (source && !source.engine) return source.part
  const { slot, index } = part
  if (['fins', 'boost', 'utility', 'chute'].includes(slot))
    return restoreSide({ slot, index, at: 0.5, angle: 0, copies: symmetry })
  return { slot, index, sides: [] }
}

export function canPark(part) {
  return part.slot !== 'separator' && !(['boost', 'fins'].includes(part.slot) && !part.index)
}

export function restoreLoose(items, level) {
  if (!Array.isArray(items)) return []
  const result = []
  for (const item of items) {
    const { node, x, y } = item ?? {}
    if (!node || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) continue
    const clean = node.copies != null ? restoreSide(node) : restoreNodes([node])[0]
    if (!clean || !canPark(partOf(clean))) continue
    const tail = clean.sides ? restoreNodes(item.tail) : []
    if (tail.length >= 32 || tail.some((n) => n.slot === 'pod')) continue
    const hardware = [clean, ...tail].flatMap((n) => [n, ...(n.sides ?? [])])
    if (
      hardware.some(
        (n) =>
          partOf(n).tier > level ||
          separatorOf(n)?.tier > level ||
          (n.engine != null && parts.engine[n.engine].tier > level),
      )
    )
      continue
    result.push({ node: clean, ...(tail.length ? { tail } : {}), x, y })
  }
  return result
}

export function lift(config, source) {
  if (source?.i == null) return config
  if (source.j == null) return compose(config, spine(config).slice(0, source.i))
  return drop(config, source.i, source.j, source.engine)
}

export function stackSource(config, i) {
  const nodes = spine(config)
  return { i, part: nodes[i], tail: nodes.slice(i + 1) }
}

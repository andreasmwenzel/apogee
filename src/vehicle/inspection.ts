import {
  anchors,
  accessoryPosition,
  radialBody,
  compose,
  geometry,
  mountId,
  mountHeight,
  partOf,
  radial,
  separatorOf,
  spine,
} from './assembly.ts'
import { parts, type Part, type Design } from './parts.ts'

export interface Installed {
  key: string
  i: number
  j: number
  copy: number
  copies: number
  part: Part
  rank: number
  tankNumber?: number
  port?: number
  fill?: number
  x: number
  y: number
  z: number
}

export function installedParts(config: Design, count = Infinity) {
  const { rows, sideRank } = geometry(config, count)
  const pins = anchors(config, count)
  const result: Installed[] = []
  const main = rows.findLast(({ n }) => n.slot === 'tank')?.rank
  for (const { n, p, i, base, size, rank } of rows) {
    const axial = pins.find((t) => t.i === i && t.j < 0)
    const root = { i, j: -1, copy: 0, copies: 1, rank, x: 0, y: base + size / 2, z: 0 }
    result.push({
      ...root,
      key: String(i),
      part: p,
      port: axial?.id,
      fill: axial ? (n.fills?.[0] ?? (main === rank ? (config.fill ?? 100) : 100)) : undefined,
    })
    const joint = separatorOf(n)
    if (joint && i < rows.length - 1)
      result.push({ ...root, key: i + '-joint', part: joint, y: base - rows[i + 1].rise / 2 })
    for (const [j, m] of n.sides.entries()) {
      if ((radial(m) || m.onRadial) && count < sideRank) continue
      const part = partOf(m)
      for (let copy = 0; copy < m.copies; copy++) {
        const a = (m.slot === 'chute' ? Math.PI / 2 : m.angle) + (2 * Math.PI * copy) / m.copies
        const r =
          m.slot === 'chute' && m.copies === 1 ? 0 : p.diameter / 2 + (m.slot === 'separator' ? 0.06 : 0.31)
        const pin = pins.find((t) => t.i === i && t.j === j && t.copy === copy)
        const key = m.ids?.[copy] ?? mountId(i, j, copy)
        const y =
          pin?.y ??
          (m.slot === 'chute'
            ? m.copies > 1
              ? base + 0.95
              : base +
                size -
                (part.slot === 'chute' && part.drogue ? 1.04 : p.id === 'pod-pioneer' ? 0.42 : 0.295)
            : base + mountHeight(p, m.at))
        const pos = m.onRadial && m.slot !== 'chute' ? accessoryPosition(n, base, m, copy) : undefined
        const body = radial(m) && p.slot === 'tank' ? radialBody(p, base, m) : undefined
        const side = {
          i,
          j,
          copy,
          copies: m.copies,
          x: pos?.x ?? (body?.distance ?? r) * Math.sin(a),
          y: pos?.y ?? (body ? body.start + body.length / 2 : y),
          z: pos?.z ?? (body?.distance ?? r) * Math.cos(a),
          rank: radial(m) || m.onRadial ? sideRank : rank,
        }
        result.push({ ...side, key, part, port: pin?.id, fill: pin ? (m.fills?.[copy] ?? 100) : undefined })
        if (m.engine != null && part.slot === 'tank')
          result.push({
            ...side,
            key: key + '-engine',
            part: parts.engine[m.engine],
            y: y - part.length / 2 - 1.14,
          })
        const sep = separatorOf(m)
        if (sep) result.push({ ...side, key: key + '-joint', part: sep, x: side.x * 0.6, z: side.z * 0.6 })
      }
    }
  }
  for (const part of result)
    if (part.port != null) part.tankNumber = pins.findIndex((t) => t.id === part.port) + 1
  return result
}

export function setTankFill(c: Design, key: string, percent: number, mirror: boolean) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) return
  const item = installedParts(c).find((p) => p.key === key)
  if (item?.port == null) return
  const nodes = structuredClone(spine(c))
  const node = nodes[item.i]
  const tank = item.j === -1 ? node : node.sides[item.j]
  tank.fills = Array.from({ length: item.copies }, (_, k) =>
    mirror || k === item.copy ? percent : (tank.fills?.[k] ?? 100),
  )
  return compose(c, nodes)
}

// The flight plan preset replaces individual loads only on the main stack.
export function mainTanks(c: Design) {
  const { rows } = geometry(c)
  const rank = rows.findLast(({ n }) => n.slot === 'tank')?.rank
  return rows.filter((r) => r.rank === rank && r.n.slot === 'tank').map((r) => r.n)
}

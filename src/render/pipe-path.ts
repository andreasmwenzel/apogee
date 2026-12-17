import { geometry } from '../vehicle/assembly.ts'
import { tankPorts } from '../vehicle/plumbing.ts'
import { parts, type Design } from '../vehicle/parts.ts'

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

export function pipePaths(config: Partial<Design>, count: number) {
  if (!config.pipes?.length) return []
  const points = anchors(config, count)
  return config.pipes.flatMap((pipe) => {
    const a = points.find((p) => p.id === pipe.from),
      b = points.find((p) => p.id === pipe.to)
    if (!a || !b) return []
    const path = [a, b].map((p) => ({ x: p.x, y: p.y, z: p.z + (p.j < 0 ? 1.08 : 0.77) }))
    return [{ a, b, path }]
  })
}

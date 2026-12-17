import { anchors } from '../vehicle/assembly.ts'
import type { Design } from '../vehicle/parts.ts'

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

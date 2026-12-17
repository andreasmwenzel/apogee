import type { Installed } from '../vehicle/inspection.ts'
import type { PickResult } from '../vehicle/attachment.ts'

type Point = { x: number; y: number }
type Project = (x: number, y: number, z: number) => Point | null | undefined

// Use the same camera transform as the last frame, including pad and flight zoom.
let project: Project = () => undefined
export function setProjection(next: Project) {
  project = next
}
export function projectPart(p: Installed) {
  return project(p.x, p.y, p.z)
}

export function hitPart(
  items: Installed[],
  point: Point,
  hit: PickResult | null | undefined,
  canvasFlight: boolean,
) {
  let best: Installed | undefined,
    distance = Infinity
  for (const item of items) {
    if (
      !canvasFlight &&
      (!hit ||
        item.i !== hit.node ||
        item.j !== (hit.sideIndex ?? -1) ||
        item.part.slot !== (hit.branchEngine ? 'engine' : hit.slot))
    )
      continue
    const screen = projectPart(item)
    if (!screen) continue
    const d = Math.hypot(screen.x - point.x, screen.y - point.y)
    if (canvasFlight) {
      const edge = project(item.x + 1, item.y, item.z)
      const unit = edge ? Math.hypot(screen.x - edge.x, screen.y - edge.y) : 0
      const p = item.part
      const radius = 'length' in p ? p.length / 2 + 0.9 : item.j < 0 ? 1.25 : 0.7
      if (d > Math.max(12, unit * radius)) continue
    }
    if (d < distance) {
      distance = d
      best = item
    }
  }
  return best
}

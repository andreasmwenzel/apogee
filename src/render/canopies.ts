import type { Flight } from '../flight/sim.ts'
import { parts } from '../vehicle/catalog.ts'

export function canopyColor(index: number, trim: string) {
  const pack = parts.chute[index]
  return pack.radial ? '#3589e6' : pack.drogue ? '#ffb326' : trim
}

// Fan the suspension lines about the direction opposite the airflow.
// Space the canopies by inflated diameter, with the main near the centre.
export function canopies(f: Flight | null | undefined) {
  if (!f?.chute || f.landed) return []
  const list: {
    index: number
    open: number
    radius: number
    angle: number
    scale: number
    length: number
  }[] = []
  for (const pack of [...f.chutes].sort((a, b) => a.index - b.index)) {
    if (!pack.open) continue
    const radius = Math.sqrt(parts.chute[pack.index].area / parts.chute[0].area)
    for (let i = 0; i < pack.copies; i++) {
      const panel = { index: pack.index, open: pack.open, radius, angle: 0, scale: 0, length: 0 }
      if (i % 2) list.unshift(panel)
      else list.push(panel)
    }
  }
  const width = list.reduce((sum, p) => sum + p.radius, 0)
  const spacing = Math.min(0.6, 1.3 / width)
  let x = -width
  for (const p of list) {
    p.angle = (x + p.radius) * spacing
    p.scale = p.open * p.radius * Math.min(1, spacing / 0.55)
    p.length = (0.3 + 0.7 * p.open) * (p.index === 1 ? 0.66 : 1)
    x += 2 * p.radius
  }
  return list
}

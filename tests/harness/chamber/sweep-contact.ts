import { point } from '../../../src/flight/landing.ts'
import type { Assembly } from './sections.ts'

// A row of overlapping probes spans the compiled part. Rounded ends
// keep glancing contacts continuous at the joints.
export function probes(b: Assembly) {
  return b.pieces.flatMap((piece) => {
    const r = Math.min(piece.part.diameter / 2, piece.size / 2)
    const span = piece.size - 2 * r
    const n = 2 * Math.ceil(span / (2 * r))
    return Array.from({ length: n + 1 }, (_, i) => {
      const offset = piece.h - span / 2 + (i * span) / (n || 1)
      return { ...point(b, 0, offset), piece, offset, r }
    })
  })
}
export type Probe = ReturnType<typeof probes>[number]

// The first strike can leave a loose section in the path of a spinning
// neighbor. Advance conservatively using the fastest possible closing
// speed of their probe centers. Only refine pairs within reach this step.
export function nextStrike(bodies: Assembly[], dt: number) {
  let first = dt
  const sets = bodies.map(probes)
  for (const [i, a] of bodies.entries())
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j]
      const vx = a.vx - b.vx,
        vy = a.vy - b.vy
      const speed = Math.hypot(vx, vy)
      for (const p of sets[i])
        for (const q of sets[j]) {
          const x = p.x - q.x,
            y = p.y - q.y,
            radius = p.r + q.r
          const gap = Math.hypot(x, y) - radius
          const ra = p.offset
          const rb = q.offset
          const bound = speed + Math.abs(ra * a.spin) + Math.abs(rb * b.spin)
          if (gap <= 1e-9 || gap > bound * first) continue
          let t = gap / bound
          for (let k = 0; k < 24 && t < first; k++) {
            const ax = a.angle + a.spin * t,
              bx = b.angle + b.spin * t
            const dx = a.x - b.x + vx * t - ra * Math.sin(ax) + rb * Math.sin(bx)
            const dy = a.y - b.y + vy * t + ra * Math.cos(ax) - rb * Math.cos(bx)
            const distance = Math.hypot(dx, dy)
            const closing =
              -(
                dx * (vx - ra * a.spin * Math.cos(ax) + rb * b.spin * Math.cos(bx)) +
                dy * (vy - ra * a.spin * Math.sin(ax) + rb * b.spin * Math.sin(bx))
              ) / distance
            if (distance - radius <= 1e-9) {
              if (closing > 1e-6) first = t
              break
            }
            // A tangent plane separates the two probes. Bound acceleration
            // into that plane to skip safely past very shallow approaches.
            const accel = Math.abs(ra) * a.spin ** 2 + Math.abs(rb) * b.spin ** 2
            const divisor = closing + Math.sqrt(closing ** 2 + 2 * accel * (distance - radius))
            if (divisor <= 0) break
            t += (2 * (distance - radius)) / divisor
          }
        }
    }
  return first
}

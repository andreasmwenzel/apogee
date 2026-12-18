import { advanceReleased } from '../../../src/flight/separation.ts'
import { required } from '../../../src/required.ts'
import { fixture } from './debris-field.ts'

// Circular orbit has a closed-form reference.
export function orbit(batch: 1 | 6) {
  const { ships, inject } = fixture()
  inject(1)
  const f = ships[0]
  const p = required(f.released)[0]
  const r = f.b.R + 200000,
    speed = Math.sqrt(f.b.mu / r)
  Object.assign(p, { x: 0, y: r, z: 0, vx: speed, vy: 0, vz: 0 })
  const samples = []
  for (let second = 1; second <= 7200; second++) {
    for (let i = 0; i < 60; i += batch) advanceReleased(f, batch / 60, second - 1 + i / 60)
    if (!f.released) throw new Error('Lost orbital debris')
    if (second % 60 === 0 || second === 119) {
      const angle = (speed * second) / r
      const dx = r * Math.sin(angle),
        dy = r * Math.cos(angle)
      samples.push({
        second,
        x: p.x,
        y: p.y,
        z: p.z,
        error: Math.hypot(p.x - dx, p.y - dy, p.z),
      })
    }
  }
  return samples
}

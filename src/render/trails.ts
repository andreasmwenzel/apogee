import { visiblePeer } from './crew-camera.ts'
import { distance } from '../cooperative/model.ts'
import type { Flight, Measurement } from '../flight/sim.ts'
import { rotate } from '../flight/rotation.ts'
import type { RenderState } from './scene.ts'
import { localScale } from '../world/ground.ts'

type Puff = { x: number; y: number; z: number; t: number; power: number; air: number }
export const capacity = 384
// Store the wake in rotating coordinates. Even a vertical ascent would
// otherwise leave a long east-west streak as the planet turns underneath.
export class Wake {
  points: Puff[] = []
  previous?: Puff
  body?: Flight['b']
  sample(f: Flight, stale = false) {
    const { b, t } = f
    const points = this.points
    if (this.body !== b || t < (points.at(-1)?.t ?? t) - 0.5) {
      points.length = 0
      this.previous = undefined
      this.body = b
    }
    while (points.length && points[0].t < t - 24) points.shift()
    const alt = Math.hypot(f.x, f.y, f.z) - b.R
    if (stale || !f.thrust || !b.H || alt >= b.H || alt < 8 || f.landed) {
      this.previous = undefined
      return
    }
    const end = { ...rotate(b, f, -t), t, power: f.throttle, air: Math.max(0, 1 - alt / b.H) }
    const a = this.previous
    if (a && t <= a.t) return
    if (a && t - a.t < 0.8) {
      const dx = end.x - a.x,
        dy = end.y - a.y,
        dz = end.z - a.z
      const distance = Math.hypot(dx, dy, dz)
      const spacing = 3 + 30 * (1 - end.air) ** 2
      if (distance < spacing && t - a.t < 0.14) return
      const count = Math.ceil(distance / spacing)
      if (count <= 48)
        for (let i = 1; i < count; i++) {
          const k = i / count
          points.push({ ...end, x: a.x + k * dx, y: a.y + k * dy, z: a.z + k * dz, t: a.t + k * (t - a.t) })
        }
    }
    points.push(end)
    this.previous = end
    if (points.length > capacity) points.splice(0, points.length - capacity)
  }
}

type Draw = (x: number, y: number, z: number, size: number, alpha: number, seed: number) => void
export function trailHistory() {
  const wakes = new Map<string, Wake>()
  return (s: RenderState, m: Measurement | undefined, height: number, draw: Draw) => {
    const own = s.f
    if (!own || !m || s.view !== 'pad' || !own.b.H) {
      wakes.clear()
      return
    }
    const live = new Set<string>()
    function emit(id: string, f: Flight, stale = false) {
      live.add(id)
      let wake = wakes.get(id)
      if (!wake) {
        wake = new Wake()
        wakes.set(id, wake)
      }
      wake.sample(f, stale)
      for (const p of wake.points) {
        const age = f.t - p.t
        if (age < 0 || age >= 24) continue
        const q = rotate(f.b, p, f.t)
        const seed = p.t * 6.7 + Number(id.slice(5)) * 17
        const spread = 1 - p.air
        const size = 8 + Math.sqrt(age) * 9 + spread * spread * 110
        const dx = q.x - ownX,
          dy = q.y - ownY,
          dz = q.z - ownZ
        const x =
          dx * frame.ex + dy * frame.ey + age * (1.8 + Math.sin(seed * 0.17)) + 0.115 * size * Math.sin(seed)
        const y = dx * frame.ux + dy * frame.uy + dz * frame.uz - 5
        const z = -dx * frame.nx - dy * frame.ny - dz * frame.nz + age * Math.cos(seed * 0.23)
        const alpha = 0.56 * p.power * p.air ** 1.6 * (1 - age / 24) ** 2 * Math.min(1, (age + 0.02) * 9)
        draw(x * localScale, y * localScale - height / 2, z * localScale, size * localScale, alpha, seed)
      }
    }
    const frame = m,
      ownX = own.x,
      ownY = own.y,
      ownZ = own.z
    emit('crew-' + (s.shared?.pad ?? 0), own)
    for (const peer of s.companions ?? [])
      if (!peer.pad && peer.b === own.b && distance(own, peer.at()) <= 90000 && visiblePeer(own, peer.at()))
        emit(peer.id, peer.at(), peer.stale)
    for (const id of wakes.keys()) if (!live.has(id)) wakes.delete(id)
  }
}

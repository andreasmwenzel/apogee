import { visiblePeer } from './crew-camera.ts'
import { distance } from '../cooperative/model.ts'
import type { Flight, Measurement } from '../flight/sim.ts'
import { rotate } from '../flight/rotation.ts'
import type { RenderState } from './scene.ts'
import { localScale } from '../world/ground.ts'

type Sample = {
  x: number
  y: number
  z: number
  t: number
  power: number
  air: number
  pitch: number
  yaw: number
}
type Puff = Sample & {
  seed: number
  curl: number
  drift: number
  width: number
  density: number
  east: number
  up: number
  south: number
}
export const capacity = 256
// Store the wake in rotating coordinates. Even a vertical ascent would
// otherwise leave a long east-west streak as the planet turns underneath.
export class Wake {
  points: Puff[] = []
  previous?: Sample
  body?: Flight['b']
  private readonly phase: number

  constructor(pilot = 0) {
    this.phase = pilot * 17
  }

  private add(p: Sample) {
    const seed = p.t * 5.3 + this.phase
    const curl = Math.sin(seed) + 0.46 * Math.sin(2.73 * seed)
    const drift = Math.sin(seed * 0.23) + 0.54 * Math.cos(seed * 0.51)
    const width = 1 + 0.14 * Math.cos(seed * 1.37) + 0.09 * Math.sin(seed * 3.7)
    const density =
      p.power * p.air ** 1.6 * (0.84 + 0.22 * Math.cos(seed * 0.81) + 0.15 * Math.sin(seed * 4.7))
    const east = Math.sin(p.pitch) * Math.cos(p.yaw),
      up = Math.cos(p.pitch),
      south = -Math.sin(p.pitch) * Math.sin(p.yaw)
    // Neighbouring sprites share the large eddies, but sample different
    // patches of the turbulence texture to avoid repeating bands.
    this.points.push({ ...p, east, up, south, seed: 41 * Math.sin(seed * 17), curl, drift, width, density })
    this.previous = p
  }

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
    const end = {
      ...rotate(b, f, -t),
      t,
      pitch: f.pitch,
      yaw: f.yaw,
      power: f.throttle,
      air: Math.max(0, 1 - alt / b.H),
    }
    const a = this.previous
    if (a && t <= a.t) return
    if (a && t - a.t < 0.8) {
      const dx = end.x - a.x,
        dy = end.y - a.y,
        dz = end.z - a.z
      const distance = Math.hypot(dx, dy, dz)
      // Keep the unsampled remainder for the next frame. Otherwise the
      // optical density changes with frame rate and multiplayer update rate.
      const spacing = 5 + 36 * (1 - end.air) ** 2
      const count = Math.floor(distance / spacing)
      if (!count && t - a.t < 0.24) return
      if (count && count <= 48) {
        for (let i = 1; i <= count; i++) {
          const k = (i * spacing) / distance
          this.add({ ...end, x: a.x + k * dx, y: a.y + k * dy, z: a.z + k * dz, t: a.t + k * (t - a.t) })
        }
      } else this.add(end)
    } else this.add(end)
    if (points.length > capacity) points.splice(0, points.length - capacity)
  }
}

export type TrailState = Pick<RenderState, 'f' | 'view' | 'shared' | 'companions'>
type Draw = (x: number, y: number, z: number, size: number, alpha: number, seed: number) => void
export function trailHistory() {
  const wakes = new Map<string, Wake>()
  return (s: TrailState, m: Measurement | undefined, height: number, draw: Draw, turn = 0) => {
    const own = s.f
    if (!own || !m || s.view !== 'pad' || !own.b.H) {
      wakes.clear()
      return
    }
    const nozzle = height / 2 + 12 * localScale
    const live = new Set<string>()
    function emit(id: string, f: Flight, stale = false, vessel?: number) {
      if (vessel !== undefined) id = 'ship-' + vessel
      live.add(id)
      let wake = wakes.get(id)
      if (!wake) {
        wake = new Wake(Number(id.slice(5)))
        wakes.set(id, wake)
      }
      wake.sample(f, stale)
      const angle = f === own ? turn : 0
      const cos = Math.cos(angle),
        sin = Math.sin(angle)
      const ship = f === own ? origin : local(f.x, f.y, f.z)
      const points = wake.points
      for (let i = 0; i < points.length; i++) {
        const p = points[i]
        const age = f.t - p.t
        if (age <= 0 || age >= 24) continue
        const dx = p.x - origin.x,
          dy = p.y - origin.y,
          dz = p.z - origin.z
        const x = dx * east.x + dy * east.y + dz * east.z
        const y = dx * up.x + dy * up.y + dz * up.z
        const z = dx * north.x + dy * north.y + dz * north.z
        // Leave clear air beyond the flame, even during a slow liftoff.
        const rx = p.x - ship.x,
          ry = p.y - ship.y,
          rz = p.z - ship.z
        const range = Math.sqrt(rx * rx + ry * ry + rz * rz)
        // Slow burns still expel gas. Let it drift down the exhaust axis
        // while preserving the clear gap and original spacing at speed.
        const jet = Math.max(0, Math.min(60, age * 32) - range)
        const bloom = Math.min(1, (range + jet - 32) / 36, age * 6)
        if (bloom <= 0) continue
        const spread = (1 - p.air) ** 2
        const size = (11 + 11 * Math.sqrt(age) + spread * 110) * p.width
        const tail = Math.min(1, (capacity - points.length + i) / 40)
        const alpha = Math.min(1, (p.density * bloom * tail * (1 - age / 24) ** 2) / (1 + age * 0.29))
        if (alpha < 0.004) continue
        const wind = age * (1.8 + 1.5 * p.drift)
        const roll = size * Math.min(0.16, age * 0.092)
        const offset = nozzle + jet * localScale
        const px = (x + wind + roll * p.curl) * localScale - offset * p.east
        const pz = (z + roll * p.drift) * localScale - offset * p.south
        draw(
          px * cos + pz * sin,
          y * localScale - offset * p.up,
          pz * cos - px * sin,
          size * localScale,
          alpha,
          p.seed + age * 0.32,
        )
      }
    }
    // Transform the camera basis once instead of rotating every particle.
    const local = (x: number, y: number, z: number) => rotate(own.b, { x, y, z }, -own.t)
    const origin = local(own.x, own.y, own.z)
    const east = local(m.ex, m.ey, 0),
      up = local(m.ux, m.uy, m.uz),
      north = local(-m.nx, -m.ny, -m.nz)
    emit('crew-' + (s.shared?.pad ?? 0), own, false, s.shared?.vessel)
    for (const peer of s.companions ?? []) {
      if (peer.pad || peer.b !== own.b) continue
      const other = peer.at()
      if (distance(own, other) <= 90000 && visiblePeer(own, other))
        emit(peer.id, other, peer.stale, peer.vessel)
    }
    for (const id of wakes.keys()) if (!live.has(id)) wakes.delete(id)
  }
}

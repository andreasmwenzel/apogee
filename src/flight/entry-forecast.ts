import type { Body } from '../world/system.ts'
import { terrainCeiling } from '../world/surface.ts'
import { clearOfPilots, type RailTarget } from './debris-rails.ts'
import { rotateBody } from './rcs.ts'
import { G0 } from './orbital-math.ts'
import { freeStep, type Released } from './separation.ts'
import { bareHullLimit } from './thermal.ts'

type Segment = {
  b: Body
  drag: number
  cold: boolean
  age: number
  remaining: number
  ax: number
  ay: number
  az: number
  heating: number
  force: number
  burn: number
}

// Room-local work allowance, independent of wall time. Late requests simply
// take the ordinary step. Never serialize a forecast or act on a future hit.
export class EntryForecasts {
  private paths = new WeakMap<Released, Segment>()
  private left = 0
  computed = 0
  sampled = 0
  begin(limit = 128) {
    this.left = limit
    this.computed = this.sampled = 0
  }

  advance(p: Released, b: Body, dt: number, players: readonly RailTarget[], drag: number, cold: boolean) {
    if (p.hit != null || dt !== 1 / 60 || !b.id) return false
    const r2 = p.x * p.x + p.y * p.y + p.z * p.z
    const air = r2 < (b.R + b.H) ** 2
    if ((!air && !p.force) || r2 <= (b.R + terrainCeiling + 1000) ** 2) return false
    if (!clearOfPilots(p, b, dt, players)) {
      this.paths.delete(p)
      return false
    }
    let s = this.paths.get(p)
    if (
      !s ||
      s.age !== p.age ||
      s.b !== b ||
      s.force !== p.force ||
      s.drag !== drag ||
      s.cold !== cold ||
      !s.remaining
    ) {
      if (!this.left) return false
      const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz)
      // Limit travel, angular change and distance to the ground guard.
      const ticks = Math.min(
        30,
        Math.floor(
          60 *
            Math.min(
              1200 / Math.max(speed, 1),
              0.25 / Math.max(0.01, Math.abs(p.rate) + Math.abs(p.yawRate) + Math.abs(p.rollRate)),
              (Math.sqrt(r2) - b.R - terrainCeiling - p.length - p.radius) / (speed + b.gravity),
            ),
        ),
      )
      if (ticks < 4 || (p.temperature ?? 285) > bareHullLimit - 20) return false
      const burn = p.force && p.isp ? (p.force * dt) / (G0 * p.isp) : 0
      if (p.force && (!burn || burn * ticks * 2 >= Math.min(p.fuel, p.mass * 0.02))) return false
      this.left--
      this.computed++
      const h = ticks * dt
      // Estimate acceleration and heating at the middle of the interval.
      const mid = { ...p }
      freeStep(mid, b, (h - dt) / 2, drag, cold)
      if (mid.hit != null || mid.x ** 2 + mid.y ** 2 + mid.z ** 2 < (b.R + b.H) ** 2 !== air) return false
      const end = { ...mid }
      freeStep(end, b, h, drag, cold)
      const dx = end.vx - mid.vx,
        dy = end.vy - mid.vy,
        dz = end.vz - mid.vz
      if (end.hit != null || dx * dx + dy * dy + dz * dz > (0.04 * speed) ** 2) return false
      const ax = dx / h,
        ay = dy / h,
        az = dz / h
      const x = p.x + h * (p.vx + dx / 2),
        y = p.y + h * (p.vy + dy / 2),
        z = p.z + h * (p.vz + dz / 2)
      if (x * x + y * y + z * z < (b.R + b.H) ** 2 !== air) return false
      s = {
        b,
        drag,
        cold,
        force: p.force,
        burn,
        age: p.age,
        remaining: ticks,
        ax,
        ay,
        az,
        heating: ((end.temperature ?? 285) - (mid.temperature ?? 285)) / h,
      }
      this.paths.set(p, s)
    }
    this.sampled++
    p.x += dt * (p.vx + (s.ax * dt) / 2)
    p.y += dt * (p.vy + (s.ay * dt) / 2)
    p.z += dt * (p.vz + (s.az * dt) / 2)
    p.vx += s.ax * dt
    p.vy += s.ay * dt
    p.vz += s.az * dt
    p.mass -= s.burn
    p.fuel -= s.burn
    if (air && !cold) p.temperature = (p.temperature ?? 285) + s.heating * dt
    rotateBody(p, dt)
    p.age += dt
    s.age = p.age
    s.remaining--
    return true
  }
}

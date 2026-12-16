import type { Body } from '../world/system.ts'
export const G0 = 9.80665
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const rad = Math.PI / 180,
  tau = Math.PI * 2
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export function position(b: Pick<Body, 'phase' | 'rate' | 'D'>, t: number) {
  const a = b.phase + b.rate * t,
    x = Math.sin(a) * b.D,
    y = Math.cos(a) * b.D
  return { x, y, vx: y * b.rate, vy: -x * b.rate }
}

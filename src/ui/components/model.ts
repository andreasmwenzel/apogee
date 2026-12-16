import type { Measurement } from '../../flight/sim.ts'
export const num = (n: number, p = 0) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', {
        signDisplay: 'negative',
        minimumFractionDigits: p,
        maximumFractionDigits: p,
      })
    : '∞'
export const dist = (n: number) => (Math.abs(n) < 1000 ? num(n) + ' m' : num(n / 1000, 1) + ' km')
export const periapsis = (m: Pick<Measurement, 'pe' | 'ap' | 'vr'>) =>
  m.pe >= 0 ? dist(m.pe) : !Number.isFinite(m.ap) && m.vr > 0 ? 'Escape' : 'Suborbital'
export const time = (t: number) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
    .map((a) => String(a).padStart(2, '0'))
    .join(':')

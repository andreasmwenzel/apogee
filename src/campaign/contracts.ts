import type { Design } from '../vehicle/parts.ts'
import { parts } from '../vehicle/parts.ts'

export const cargo = ['Standard', 'Express', 'Research']
interface Delivery {
  success: boolean
  turn?: number
  duration?: number
  offset?: number
  dv?: number
  touchdown?: { remaining?: number; x?: number }
}
export function contract(index: number, mode: number, clears: number, config: Pick<Design, 'pod'>) {
  const level = Math.floor(index / 3)
  const leg = index % 3
  const speed = [10, 14, 17][level]
  const precision = [0.3, 0.28, 0.25][level]
  const fuel = [28, 13, 14][level]
  const center = [1.5, 1.2, 1][level]
  const turn = [80, 75, 70][level]
  const target = [
    '',
    ['Turn accuracy ≥ ' + turn + '%', 'Dock in ' + speed + ' s or less', 'Keep ' + fuel + '% descent fuel'][
      leg
    ],
    ['Keep 4,000 m/s in reserve', 'Dock within ' + precision + ' m', 'Land within ' + center + ' m'][leg],
  ][mode]
  // Keep a failed run reproducible. A clear advances the approach geometry.
  const seed = clears + mode * 71 + index * 31
  const noise = (n: number) => Math.sin(seed * 17.1 + n * 56.7)
  const variant = clears || mode
  const mass = config.pod === null ? 2900 : (parts.pod[config.pod]?.dry ?? 2900)
  const trim = Math.max(-0.08, Math.min(0.08, (2900 - mass) / 25000))
  return {
    mode,
    target,
    trim,
    mass: [0, 350, 900][mode],
    shift: variant ? noise(1) : 0,
    rate: variant ? noise(2) : 0,
    met(result: Delivery) {
      if (!mode || !result.success) return false
      // Score at debrief precision so a displayed 13% meets a 13% objective.
      if (mode === 1) {
        if (leg === 0) return result.turn != null && result.turn >= turn
        if (leg === 1) return result.duration != null && Number(result.duration.toFixed(1)) <= speed
        return result.touchdown?.remaining != null && Math.round(result.touchdown.remaining * 100) >= fuel
      }
      if (leg === 0) return result.dv != null && Math.round(result.dv) >= 4000
      if (leg === 1) return result.offset != null && Number(result.offset.toFixed(2)) <= precision
      return result.touchdown?.x != null && Number(Math.abs(result.touchdown.x).toFixed(1)) <= center
    },
  }
}

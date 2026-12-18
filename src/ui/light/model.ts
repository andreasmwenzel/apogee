import { Sun, Sunrise, Sunset, Moon } from 'lucide'
import { num } from '../components/model.ts'
import { rad } from '../../flight/sim.ts'
import { wrap } from '../../flight/orbital-math.ts'
import { epochs } from '../../world/ephemeris.ts'
import type { Body } from '../../world/system.ts'
export const times = [
  ['dawn', 'Morning', Sunrise],
  ['noon', 'Noon', Sun],
  ['dusk', 'Evening', Sunset],
  ['night', 'Night', Moon],
] as const
// An offline preset sets the hour at the pad at the current system time.
// Terra turns relative to Sol at its spin rate less its orbital rate.
export const presetOffset = (terra: Body, key: keyof typeof epochs, clock: number) =>
  wrap(epochs[key] + (terra.spin - terra.rate) * clock)
export function nearestTime(terra: Body, offset: number, clock: number) {
  const gap = ([key]: (typeof times)[number]) => Math.abs(wrap(presetOffset(terra, key, clock) - offset))
  return times.reduce((best, time) => (gap(time) < gap(best) ? time : best))
}
export const angle = (n: number) => num(Math.abs(n) / rad, 1) + '°'

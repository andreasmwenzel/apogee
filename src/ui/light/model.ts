import { Sun, Sunrise, Sunset, Moon } from 'lucide'
import { num } from '../components/model.ts'
import { rad } from '../../flight/sim.ts'
export const times = [
  ['dawn', 'Morning', Sunrise],
  ['noon', 'Noon', Sun],
  ['dusk', 'Evening', Sunset],
  ['night', 'Night', Moon],
] as const
export const angle = (n: number) => num(Math.abs(n) / rad, 1) + '°'

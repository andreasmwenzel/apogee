import type { Family, Part } from '../../vehicle/catalog/types.ts'
import { tankHeight } from '../../vehicle/assembly.ts'
import { available } from '../../vehicle/parts.ts'
import { canopyIcon } from '../staging/model.ts'
import {
  Unlink,
  Flame,
  Rocket,
  RotateCcw,
  Box,
  Satellite,
  Triangle,
  Cylinder,
  RadioTower,
  Camera,
  Battery,
  Sun,
  Package,
  Radio,
  Lightbulb,
  Grid3x3,
} from 'lucide'
export const symbols = {
  chute: canopyIcon,
  separator: Unlink,
  pod: Box,
  tank: Cylinder,
  engine: Flame,
  boost: Rocket,
  fins: Triangle,
  utility: Satellite,
}
export const attachments = {
  rcs: Flame,
  wheel: RotateCcw,
  rod: RadioTower,
  lens: Camera,
  solar: Sun,
  bay: Package,
  dish: Radio,
  lamp: Lightbulb,
  box: Battery,
  grid: Grid3x3,
}
export const all = available()

export const familyColors = {
  Breeze: '#8de3bb',
  Stratus: '#8edaff',
  Thunder: '#ffb680',
  Lumen: '#f2ce80',
  Zenith: '#c5b2ff',
} satisfies Record<Family, string>

export const ranges = {
  tank: ['All heights', 'Under 5 m', '5–8 m', 'Over 8 m'],
  engine: ['All thrust levels', 'Under 500 kN', '500–1,500 kN', 'Over 1,500 kN'],
}

export function inRange(p: Part, slot: 'tank' | 'engine', range: number) {
  if (p.slot !== slot) return false
  const [value, low, high] = p.slot === 'tank' ? [tankHeight(p), 5, 8] : [p.force / 1000, 500, 1500]
  return (value < low ? 1 : value <= high ? 2 : 3) === range
}

export function partLabel(p: Part) {
  return 'family' in p ? p.family + ' ' + p.name : p.name
}

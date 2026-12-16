import { available } from '../../vehicle/parts.ts'
import { canopyIcon } from '../staging/model.ts'
import {
  Unlink,
  Flame,
  Rocket,
  RotateCcw,
  Orbit,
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
  upper: Orbit,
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

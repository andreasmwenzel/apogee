import { ArrowDown, ArrowUp, Crosshair, Undo2, Navigation2 } from 'lucide'
export const modes = {
  free: { icon: Crosshair, label: 'Free' },
  prograde: { icon: Navigation2, label: 'Prograde' },
  retrograde: { icon: Undo2, label: 'Retrograde' },
  up: { icon: ArrowUp, label: 'Radial out' },
  down: { icon: ArrowDown, label: 'Radial in' },
}

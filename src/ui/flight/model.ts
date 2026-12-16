import type { Flight as Craft } from '../../flight/sim.ts'
import { ArrowDown, ArrowUp, Crosshair, Undo2, Navigation2 } from 'lucide'
import { orbitTarget } from '../../flight/sim.ts'
import { dist, time } from '../components/model.ts'
export const transferStatus = (f: Craft) =>
  f.transfer &&
  f.transfer.target.name +
    ' · ' +
    (f.transfer.leg === 'Wait'
      ? 'Waiting for alignment'
      : f.transfer.leg + ' ' + time(Math.max(0, (f.transfer.eta ?? f.t) - f.t)))
export const modes = {
  free: { icon: Crosshair, label: 'Free' },
  prograde: { icon: Navigation2, label: 'Prograde' },
  retrograde: { icon: Undo2, label: 'Retrograde' },
  up: { icon: ArrowUp, label: 'Radial out' },
  down: { icon: ArrowDown, label: 'Radial in' },
}
export function assistTip(f: Craft) {
  const target = orbitTarget(f.b, f.config)
  if (f.phase === 'Coast to apoapsis') return 'Coasting · Burn in ~' + Math.ceil(f.ignitionIn ?? 0) + ' s'
  if (f.phase === 'Circularizing') return 'Burning east to raise periapsis'
  if (f.phase === 'Gravity turn') return 'Turning east · Target ' + dist(target)
  return 'Climbing · Target ' + dist(target)
}

import type { draftPerformance } from '../../flight/propulsion.ts'
import type { Flight } from '../../flight/sim.ts'
import type { MoveStage } from '../../app/controllers.ts'
import type { StageAction } from '../../vehicle/staging.ts'
import type { IconNode } from 'lucide'
import { Flame } from 'lucide'
export const canopyIcon: IconNode = [
  [
    'path',
    { d: 'M2 11a10 10 0 0 1 20 0H2Zm0 0 9 9m11-9-9 9M8 11l3 9m5-9-3 9M8 11Q8 4 12 1q4 3 4 10M10 20h4v3h-4z' },
  ],
]
export const packLabels = ['Main', 'Drogue', 'Radial']
export const verbs = { ignite: 'Ignite', drop: 'Separate', deploy: 'Deploy' }
export const axialIcon: IconNode = [['path', { d: 'M3 10h18M3 14h18M8 6l4-4 4 4M8 18l4 4 4-4' }]]
export const radialIcon: IconNode = [['path', { d: 'M10 3v18M14 3v18M6 8l-4 4 4 4M18 8l4 4-4 4' }]]
export const iconFor = (a: StageAction) =>
  a.kind === 'ignite' ? Flame : a.kind === 'deploy' ? canopyIcon : a.radial ? radialIcon : axialIcon
export const nameOf = (a: StageAction) => (a.covered ? 'Arm' : verbs[a.kind]) + ' ' + a.part
export const caution = (a: StageAction) =>
  a.skipped
    ? 'Leaves with an earlier separation'
    : a.releases
      ? 'Releases ' + a.releases + ' stages'
      : a.covered
        ? 'Ignites when exposed'
        : null
export interface ActionProps {
  a: StageAction
  f: Flight | null
  sequence: StageAction[][]
  from: number
  moveStage: MoveStage
}
export const numberOf = (n: number) => String(n).padStart(2, '0')

export function launchWarning(stats: NonNullable<ReturnType<typeof draftPerformance>>) {
  if (!stats.thrust) return 'Add ignition to Launch'
  if (stats.ratio <= 1) return 'Insufficient thrust'
  return null
}

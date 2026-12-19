import type { Command } from '../flight/commands.ts'
import type { ImpactSettings } from '../flight/impact-settings.ts'
import type { connectMission } from '../cooperative/client.ts'
import type { AscentView } from '../ascent/flight.ts'
import type { campaign } from '../campaign/index.ts'
import type { FleetClient } from '../fleet/client.ts'
import type { Registry } from '../fleet/registry.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import type { Session } from '../flight/session.ts'
import type { HoldMode } from '../flight/wheels.ts'
import type { Design } from '../vehicle/parts.ts'
import type { StageMove } from '../vehicle/staging.ts'
import type { createFleetActions } from './fleet-actions.ts'
import type { createFlightEvents } from './flight-events.ts'
import type { createNavigation } from './navigation.ts'
import type { AppState, Workshop, loadProfile } from './profile.ts'
import type { createSound } from './sound.ts'
import type { createWorkshop } from './workshop.ts'

export interface Runtime {
  transfer?: { step: () => void; input: (command: Command) => void }
  snapshot?: () => void
  boarded?: () => void
  shared?: ReturnType<typeof connectMission>
  session: Session
  workshop: Workshop | null
  sound: ReturnType<typeof createSound> | null
  dirty: boolean
  credit: number
  autosave: number
  sortie: AscentView | null
}
export type ControlAxis = 'surge' | 'heave' | 'slide' | 'lift' | 'steer' | 'yaw' | 'bank' | 'trim'
export type NodeAxis = 'angle' | 'eta' | 'prograde' | 'normal' | 'radial'
type ButtonCommand =
  | 'removeNode'
  | 'appendNode'
  | 'execute'
  | 'flyNode'
  | 'finishBurn'
  | 'untarget'
  | 'disarm'
  | 'circularize'
  | 'gear'
  | 'relaunch'
  | 'dock'
  | 'refuel'
  | 'undock'
  | 'sample'
  | 'eva'
  | 'pause'
  | 'warp'
  | 'stage'
  | 'stageLock'
  | 'jump'
  | 'wheels'
  | 'rcs'
  | 'refillPack'
  | 'node'

// Session dispatch also accepts untrusted recordings. Require the matching payload
// when controllers originate a command.
export type Send = (
  ...args:
    | [command: 'impacts', value: ImpactSettings]
    | [command: ButtonCommand]
    | [command: 'dock', plan: 'fast' | 'economy' | 'target']
    | [command: 'pause', enabled: boolean]
    | [command: 'warp', speed: number | 'up' | 'down' | 'physicsUp' | 'physicsDown']
    | [command: 'node', change: { axis: NodeAxis; amount: number }]
    | [command: ControlAxis | 'throttle', value: number]
    | [command: 'hold', mode: HoldMode]
    | [command: 'fieldTrip', value: { config: Design }]
    | [command: 'launch', value: { site: number; config: Design; tier: number }]
    | [command: 'staging', value: StageMove]
) => boolean

interface Services {
  s: AppState
  runtime: Runtime
  vessels: Registry
  expedition: ReturnType<typeof campaign>
  reduce: MediaQueryList
  save: () => void
  action: (command: string) => void
  send: Send
  render: () => void
  paint: () => void
  paintDebug: () => void
  invalidate: () => void
  dirty: () => void
  roomStatus: () => void
  notify: (text: string) => void
  finish: () => void
  program: () => void
  settings: () => void
  tickFleet: FleetClient
  newSession: (checkpoint?: Checkpoint) => void
  loadWorkshop: ReturnType<typeof loadProfile>['loadWorkshop']
}
export type Host<K extends keyof Services> = Pick<Services, K>
export type Navigation = ReturnType<typeof createNavigation>
export type Events = ReturnType<typeof createFlightEvents>
export type Vessels = ReturnType<typeof createFleetActions>
export type WorkshopControls = ReturnType<typeof createWorkshop>
export type EditNode = Navigation['editNode']
export type MoveStage = WorkshopControls['moveStage']

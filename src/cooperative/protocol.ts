import type { Laboratory } from '../progress/career.ts'
import type { ImpactSettings } from '../flight/impact-settings.ts'
import type { DebrisDelta } from './debris-feed.ts'
import type { Wreck } from '../flight/wreck.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import type { Design } from '../vehicle/parts.ts'
import type { Track } from './model.ts'
import { record } from '../validation.ts'
import type { Command } from '../flight/commands.ts'

export const roomKey = /^[a-f0-9]{32}$/
export const rates = [1, 2, 3, 4, 10, 20, 50]
export interface ScenarioAction {
  framingHeight?: number
  label: string
  progress: string
  complete: string
  camera?: { zoom: number; azimuth: number; tilt: number; tags?: boolean }
  owner: number
  remaining: number
  armed: boolean
}
export interface HostStatus {
  workshop?: string
  lab?: Laboratory
  generation: number
  frozen: boolean
  own: number
  controlled: number
  online: number[]
  ships: { seat: number; pilot: string; name: string }[]
  holder?: number
  warning?: { token: string; message: string }
  launch: boolean
  segment: boolean
  saved: boolean
}
export interface Update {
  authority?: HostStatus
  scenario?: ScenarioAction
  id: number
  host: number
  roster: number[]
  ready?: number[]
  impacts?: ImpactSettings
  tick: number
  rate: number
  ack: number
  reason: string
  message?: string
  cues?: string[]
  contacts?: number[]
  tracks: Track[]
  debris?: DebrisDelta
  shapes?: { id: number; design: Design; capsule: boolean; wreck?: Wreck }[]
  coastWreck?: boolean
  state?: Checkpoint
  stop: boolean
}
export interface SharedStatus {
  authority?: HostStatus
  scenario?: ScenarioAction
  wreckAge?: number
  impacts?: ImpactSettings
  vessel?: number
  camera?: string
  alternateZoom?: number
  tags?: boolean
  pad: number
  ready: boolean
  readyCount: number
  connected: boolean
  host: boolean
  name: string
  rate: number
  reason: string
  stop: boolean
  pilots: string[]
}
export function allowed(value: unknown): value is Command {
  if (!record(value) || typeof value.type !== 'string') return false
  return [
    'launch',
    'steer',
    'trim',
    'bank',
    'yaw',
    'throttle',
    'stage',
    'stageLock',
    'staging',
    'hold',
    'wheels',
    'rcs',
    'slide',
    'heave',
    'surge',
    'gear',
    'node',
    'removeNode',
    'appendNode',
    'circularize',
    'flyNode',
    'finishBurn',
    'execute',
    'disarm',
    'relaunch',
  ].includes(value.type)
}
// Mode permission only. The session still checks the current flight and payload.
export function available(shared: { host: boolean; authority?: HostStatus } | undefined, type: string) {
  if (!shared) return true
  if (type === 'warp')
    return shared.host || (!!shared.authority?.holder && shared.authority.holder === shared.authority.own)
  return allowed({ type })
}
export function isUpdate(data: unknown): data is Update {
  return (
    !!data && typeof data === 'object' && 'tick' in data && 'tracks' in data && Array.isArray(data.tracks)
  )
}

import type { Models } from '../render/palette.ts'
import type { AscentView } from '../ascent/flight.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import type { Design } from '../vehicle/parts.ts'
import type { contract } from './contracts.ts'
import type { records } from './record.ts'

export type Job = ReturnType<typeof contract>
export type Log = ReturnType<typeof records>

export interface Landing {
  x: number
  vx: number
  vy: number
  remaining: number
  time: number
}

export interface Debrief {
  success: boolean
  score: number
  headline: string
  detail: string
  stats: [string, string][]
}

export interface LaunchResult extends Debrief {
  turn: number
  dv: number
  checkpoint?: Checkpoint
}

export interface CaptureResult extends Debrief {
  duration: number
  offset: number
}

export type LandingResult = Debrief & ({ success: true; touchdown: Landing } | { success: false })

export type Result = LaunchResult | CaptureResult | LandingResult

export interface Mission {
  models: Models
  job: Job
  finish: (result: Result) => void
  exit: () => void
  level: number
  reserve: number
  sound: boolean
  best: number
  config: Design
  name: string
  onFlight: (view: AscentView | null) => void
}

export interface DeckState {
  index: number
  book: boolean
  manifest: boolean
  mode: number
  report: Result | null
  previous?: number
  job?: Job
}

export type Dispatch = (
  ...args:
    | [command: 'load' | 'pick', value: number]
    | [
        command:
          | 'sound'
          | 'play'
          | 'room'
          | 'full'
          | 'manifest'
          | 'book'
          | 'next'
          | 'sandbox'
          | 'build'
          | 'continue',
      ]
) => void

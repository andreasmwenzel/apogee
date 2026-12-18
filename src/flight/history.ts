import type { Command } from './commands.ts'
import type { FlightEvent } from './session.ts'
import { snapshot, type Checkpoint, type SessionState } from './session-state.ts'

// Bump these independently when stepping semantics or part data change.
// Save compatibility is separate from reproducing the same trajectory.
export const model = { engine: 1, catalogue: 1, format: 1 } as const
export type FlightMode = 'standard' | 'sandbox' | 'debug'

export function recordMode(state: Pick<Checkpoint, 'mode' | 'impacts'>): FlightMode {
  return state.impacts ? 'debug' : (state.mode ?? 'sandbox')
}

export function participation(mode: FlightMode, current: FlightMode) {
  if (current === 'debug') return 'local-only'
  if (current === 'sandbox' && mode === 'standard') return 'player-reported'
  if (mode === 'debug') return 'local-only'
  return mode === 'sandbox' ? 'player-reported' : 'eligible'
}

export interface Segment {
  model: typeof model
  mode: FlightMode
  start: Checkpoint
  end: Checkpoint
  steps: number
  inputs: { step: number; command: Command }[]
  events: FlightEvent[]
  boundary: string
}

// Steps count calls, including those after loss when the session tick is
// frozen but released vehicles still move. Same-step inputs keep their order.
export class FlightHistory {
  private start?: Checkpoint
  private external = false
  private steps = 0
  private inputs: Segment['inputs'] = []
  private events: FlightEvent[] = []
  private boundary = ''

  private readonly write: (segment: Segment) => void
  constructor(write: (segment: Segment) => void) {
    this.write = write
  }

  begin(state: SessionState) {
    if (state.f && !this.start) this.start = snapshot(state)
  }
  restart(state: SessionState) {
    this.start = state.f ? snapshot(state) : undefined
    this.external = false
    this.steps = 0
    this.inputs = []
    this.events = []
    this.boundary = ''
  }
  event(event: FlightEvent) {
    if (!this.start) return
    this.events.push({ ...event })
    if (event.type !== 'notice') this.boundary = event.type
  }
  accepted(state: SessionState, command: Command) {
    // Launch observers install career state and allocate a vessel ID.
    // Start with that complete baseline rather than replaying UI callbacks.
    if (!this.start) {
      this.begin(state)
      return
    }
    this.inputs.push({ step: this.steps, command: structuredClone(command) })
    if (command.type === 'impacts') this.boundary = 'physics'
    this.check(state)
  }
  interaction() {
    this.external = true
  }
  advanced(state: SessionState) {
    if (!this.start) return
    this.steps++
    this.check(state)
  }
  private check(state: SessionState) {
    const f = state.f
    if (!this.start?.flight || !f) return
    const interval = f.q || f.landing ? 10 : f.throttle || f.thrust ? 30 : 1800
    if (
      this.boundary ||
      this.inputs.length >= 256 ||
      this.events.length >= 128 ||
      f.t - this.start.flight.t >= interval ||
      this.steps >= 108000
    )
      this.flush(state, this.boundary || 'interval')
  }
  flush(state: SessionState, boundary: string) {
    if (!this.start || (!this.steps && !this.inputs.length && !this.events.length)) return
    const end = snapshot(state)
    const segment: Segment = {
      model,
      mode: recordMode(end),
      start: this.start,
      end,
      steps: this.steps,
      inputs: this.inputs,
      events: this.events,
      boundary: this.external ? 'traffic' : boundary,
    }
    this.start = end
    this.external = false
    this.steps = 0
    this.inputs = []
    this.events = []
    this.boundary = ''
    this.write(segment)
  }
}

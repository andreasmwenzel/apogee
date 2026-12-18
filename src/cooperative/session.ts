import { createSession } from '../flight/session.ts'
import { snapshot, type SessionState, type Checkpoint } from '../flight/session-state.ts'

// The room owns time for both the authority and local prediction. Shared
// flights use Sandbox assistance even when a pilot brings a Career design.
export function roomSession(options: { epoch?: number; checkpoint?: Checkpoint } = {}) {
  return createSession({ ...options, externalClock: true })
}

// The room replicates debris separately. Strip it before the checkpoint clone.
export function pilotSnapshot(state: SessionState) {
  return state.f?.released ? snapshot({ ...state, f: { ...state.f, released: undefined } }) : snapshot(state)
}

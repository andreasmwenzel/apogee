import { autoExecuteTier, type Laboratory } from '../progress/career.ts'
import { createSession } from '../flight/session.ts'
import { snapshot, type SessionState, type Checkpoint } from '../flight/session-state.ts'

// The room owns time for the server and local prediction. A persistent
// Career room also enforces its research level on the server.
export function roomSession(options: { epoch?: number; checkpoint?: Checkpoint; lab?: Laboratory } = {}) {
  const { lab, ...session } = options
  return createSession({
    ...session,
    externalClock: true,
    mode: lab ? 'standard' : 'sandbox',
    canAutoExecute: () => !lab || lab.level >= autoExecuteTier,
  })
}

// The room replicates debris separately. Strip it before the checkpoint clone.
export function pilotSnapshot(state: SessionState) {
  return state.f?.released ? snapshot({ ...state, f: { ...state.f, released: undefined } }) : snapshot(state)
}

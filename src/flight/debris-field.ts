import { advanceClock } from './clock.ts'
import { advanceGroup, type ReleasedGroup } from './separation.ts'
import type { FlightExperiment } from './sim.ts'

// Negative owner IDs distinguish independent objects from piloted hulls.
// t is in the group's primary frame, whose epoch need not be the pilot's.
export interface Detached {
  id: number
  f: ReleasedGroup
}

export function advanceDetached(group: Detached, seconds: number, experiment?: FlightExperiment) {
  const { f } = group
  advanceGroup(f, seconds, f.t, experiment)
  advanceClock(f, seconds)
  return !!f.released
}

export function* obstacles(groups: readonly Detached[]) {
  for (const { id, f } of groups) if (f.released) yield { id, body: f.b, pieces: f.released, station: false }
}

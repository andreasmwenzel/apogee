import { model, type Segment } from '../src/flight/history.ts'
import { createSession, type FlightEvent } from '../src/flight/session.ts'

// Local debugging only. A replay starts from player-supplied data and
// makes no trust claim. Never replace a live flight with its result.
export function replay(segment: Segment) {
  if (segment.boundary === 'traffic') throw Error('Replay requires another vessel')
  const version = segment.model
  if (
    version.format !== model.format ||
    version.engine !== model.engine ||
    version.catalogue !== model.catalogue
  )
    throw Error('Different flight model')
  if (!Number.isSafeInteger(segment.steps) || segment.steps < 0 || segment.steps > 108000)
    throw Error('Invalid replay length')
  const session = createSession({ checkpoint: segment.start })
  const events: FlightEvent[] = []
  session.subscribe((e) => events.push(e))
  let next = 0
  for (let step = 0; step <= segment.steps; step++) {
    while (segment.inputs[next]?.step === step) {
      if (!session.dispatch(structuredClone(segment.inputs[next++].command)))
        throw Error('Rejected replay input at step ' + step)
    }
    if (step < segment.steps) session.tick()
  }
  if (next !== segment.inputs.length) throw Error('Invalid replay input order')
  return { checkpoint: session.snapshot(), events }
}

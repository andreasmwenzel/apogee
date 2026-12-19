import { registry, type Registry } from '../fleet/registry.ts'
import { integer, record } from '../validation.ts'
import { restore, validFrame } from './host.ts'
import { catchUp, sample, type Input } from './transfer.ts'
import type { FlightRoom } from './room.ts'

export interface ReturnFlight {
  tick: number
  started: number
  inputs: Input[]
}
export function trial(ws: WebSocket) {
  let id: string | undefined
  let room: FlightRoom | undefined
  let controlled = 1
  let parked: Registry | undefined
  return (data: unknown) => {
    if (document.hidden || !record(data) || typeof data.trial !== 'string') return
    try {
      if (validFrame(data.start)) {
        room = restore(data.start)
        // Account for the browser's background work as well as the live seats.
        // Keep the trial isolated from the pilot's actual saves.
        const fleet = data.start.background?.fleet
        const seats = new Set(data.start.seats.map((s) => s.vessel))
        parked =
          fleet &&
          registry(undefined, undefined, undefined, {
            clock: fleet.clock,
            serial: fleet.serial,
            entries: fleet.entries.filter((entry) => !seats.has(entry.number)),
          })
        controlled = data.start.controlled
        id = data.trial
      } else if (room && id === data.trial) {
        if (sample(data.compare)) {
          const budget = ((data.compare.tick - room.tick) * 1000) / 60
          const start = performance.now()
          parked?.advanceClock(budget / 1000)
          catchUp(room, data.compare, 'fleet', controlled)
          if (performance.now() - start > budget * 0.7) throw Error('Cannot sustain this fleet')
          ws.send(JSON.stringify({ trial: id, checked: room.tick }))
        } else if (integer(data.cut) && data.cut > room.tick) {
          ws.send(JSON.stringify({ trial: id, ready: data.cut }))
        }
      }
    } catch {
      // Declining a trial is silent: the server keeps flying and will retry.
      room = undefined
    }
  }
}

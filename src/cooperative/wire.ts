import type { FlightExperiment } from '../flight/sim.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import {
  distance,
  switches,
  track,
  type Track,
  type Mission,
  type Pilot,
  type Input,
  type Switch,
} from './model.ts'
export type Command =
  | { kind: 'reset'; orbit: boolean; disabled: Switch[] }
  | { kind: 'input'; input: Input }
  | { kind: 'rate'; value: number }
  | { kind: 'pause'; enabled: boolean }
export interface Packet {
  id: number
  host: number
  run: number
  tick: number
  rate: number
  reason: string
  ack: number
  steer: number
  pauseAt?: number
  options: FlightExperiment
  roster: number[]
  tracks: Track[]
  state?: Checkpoint['flight']
}
export function packet(room: Mission, p: Pilot, host: number, run: number, full: boolean): Packet {
  const { b, bodies: _system, ...fields } = p.f
  return {
    id: p.id,
    host,
    run,
    tick: room.tick,
    rate: room.rate,
    reason: room.reason,
    ack: p.ack,
    steer: p.steer,
    pauseAt: p.pauseAt,
    options: room.options,
    roster: [...room.pilots.keys()],
    tracks: [...room.pilots.values()].map(track),
    state: full ? { ...fields, body: b.id } : undefined,
  }
}

export function isCommand(value: unknown): value is Command & { run: number } {
  if (
    !value ||
    typeof value !== 'object' ||
    !('kind' in value) ||
    !('run' in value) ||
    typeof value.run !== 'number'
  )
    return false
  switch (value.kind) {
    case 'reset':
      return (
        'orbit' in value &&
        typeof value.orbit === 'boolean' &&
        'disabled' in value &&
        Array.isArray(value.disabled) &&
        value.disabled.every((k: unknown) => typeof k === 'string' && switches.some((s) => s === k))
      )
    case 'rate':
      return 'value' in value && typeof value.value === 'number' && [1, 2, 3, 4, 10].includes(value.value)
    case 'pause':
      return 'enabled' in value && typeof value.enabled === 'boolean'
    case 'input': {
      if (!('input' in value)) return false
      const i = value.input
      return (
        !!i &&
        typeof i === 'object' &&
        'seq' in i &&
        typeof i.seq === 'number' &&
        'steer' in i &&
        typeof i.steer === 'number' &&
        'throttle' in i &&
        typeof i.throttle === 'number' &&
        'stage' in i &&
        typeof i.stage === 'boolean'
      )
    }
    default:
      return false
  }
}

// Thin distant updates only at real time. Always publish changes of frame,
// configuration or phase. A full update also repairs dropped deltas.
export class Feed {
  prior = new Map<number, Track>()
  thin(msg: Pick<Packet, 'id' | 'rate' | 'tracks'> & { state?: unknown }) {
    const owner = msg.tracks.find((t) => t.id === msg.id)
    if (!owner) return
    msg.tracks = msg.tracks.filter((t) => {
      const prev = this.prior.get(t.id)
      const speed = Math.hypot(t.vx - owner.vx, t.vy - owner.vy, t.vz - owner.vz)
      if (
        !msg.state &&
        msg.rate === 1 &&
        prev &&
        prev.vessel === t.vessel &&
        t.t - prev.t < 0.199 &&
        prev.body === t.body &&
        prev.fins === t.fins &&
        prev.stages === t.stages &&
        prev.status === t.status &&
        !!prev.power === !!t.power &&
        prev.gear === t.gear &&
        prev.landed === t.landed &&
        !!prev.packs === !!t.packs &&
        distance(t, owner) > 200 + speed
      )
        return false
      this.prior.set(t.id, t)
      return true
    })
  }
}
export class Samples {
  current = new Map<number, Track>()
  previous = new Map<number, Track>()
  receive(msg: Pick<Packet, 'roster' | 'tracks'> & { contacts?: number[] }) {
    for (const id of this.current.keys())
      if (!msg.roster.includes(id)) {
        this.current.delete(id)
        this.previous.delete(id)
      }
    for (const t of msg.tracks) {
      const last = this.current.get(t.id)
      if (last?.vessel !== t.vessel || msg.contacts?.includes(t.id)) this.previous.delete(t.id)
      else if (last) this.previous.set(t.id, last)
      this.current.set(t.id, t)
    }
  }
}

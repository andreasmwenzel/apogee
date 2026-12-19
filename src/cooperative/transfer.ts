import type { Command } from '../flight/commands.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import { validImpactSettings } from '../flight/impact-settings.ts'
import { integer, record } from '../validation.ts'
import { required } from '../required.ts'
import { allowed } from './protocol.ts'
import type { FlightRoom } from './room.ts'

export type Input = { tick: number; command: Command }
export type Sample = { tick: number; inputs: Input[]; proof: string }
export function sample(value: unknown): value is Sample {
  return (
    record(value) &&
    integer(value.tick) &&
    typeof value.proof === 'string' &&
    Array.isArray(value.inputs) &&
    value.inputs.length <= 256 &&
    value.inputs.every(
      (item: unknown) =>
        record(item) &&
        integer(item.tick) &&
        ((allowed(item.command) && item.command.type !== 'launch') ||
          (record(item.command) &&
            item.command.type === 'impacts' &&
            validImpactSettings(item.command.value))),
    )
  )
}

// A diagnostic checksum, never an admission credential. JSON removes absent optional
// properties. Sort object keys so a reconstructed hull compares like a live hull.
export function fingerprint(states: Checkpoint[]) {
  const encoded = JSON.stringify(
    states.map(({ flight, steer, yaw, bank, trim, slide, heave, surge, lift }) => ({
      flight,
      steer,
      yaw,
      bank,
      trim,
      slide,
      heave,
      surge,
      lift,
    })),
    (_key, value: unknown) => {
      if (typeof value === 'number') return Number(value.toPrecision(12))
      if (!record(value) || Array.isArray(value)) return value
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, value[key]]),
      )
    },
  )
  let hash = 2166136261
  for (let i = 0; i < encoded.length; i++) hash = Math.imul(hash ^ encoded.charCodeAt(i), 16777619)
  return hash.toString(16)
}
export function roomProof(room: FlightRoom) {
  return fingerprint([...room.members.values()].map((m) => m.session.snapshot()))
}
export function catchUp(
  room: FlightRoom,
  packet: Sample,
  compare: 'pilot' | 'fleet' | 'none',
  controlled = 1,
) {
  if (room.rate !== 1 || packet.tick < room.tick || packet.tick - room.tick > 600)
    throw Error('Outside transfer window')
  for (const { tick, command } of packet.inputs) {
    if (tick < room.tick || tick > packet.tick) throw Error('Unordered controls')
    while (room.tick < tick) room.step()
    if (command.type === 'impacts' && !room.impacts) throw Error('Developer settings unavailable')
    room.apply(required(room.members.get(controlled)), command)
  }
  while (room.tick < packet.tick) room.step()
  if (compare === 'none') return
  const proof =
    compare === 'fleet'
      ? roomProof(room)
      : fingerprint([required(room.members.get(controlled)).session.snapshot()])
  if (proof !== packet.proof) throw Error('Flight diverged')
}

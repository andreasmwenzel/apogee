import { registry } from '../../src/fleet/registry.ts'
import { createSession } from '../../src/flight/session.ts'
import { required } from '../../src/required.ts'
import { crossing } from './launch/crossing.ts'

export function memory() {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

// Fork an actual running room immediately before the carrier leaves.
// Both hosts then fly the very same two live motors into the target.
export function departure() {
  const { room, step, b } = crossing()
  for (let i = 0; i < 90; i++) step()
  const carrier = required(room.members.get(1)).session
  const target = required(room.members.get(2)).session.snapshot()
  const db = memory()
  const fleet = registry(db)
  fleet.advanceClock(room.tick / 60)
  fleet.begin('Carrier', carrier)
  fleet.park(carrier, 'retired')
  room.leave(1)
  function board(world = registry(db)) {
    const pilot = createSession({ checkpoint: target, traffic: world.traffic })
    world.begin('Target', pilot)
    return { pilot, world }
  }
  return { db, room, step, b, fleet, board }
}

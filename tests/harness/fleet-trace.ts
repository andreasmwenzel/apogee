// Input is a closed copy of the system at boarding. This exercises the
// registry, clock and traffic adapter without any DOM or live storage.
import { registry } from '../../src/fleet/registry.ts'
import { createSession } from '../../src/flight/session.ts'
import type { Command } from '../../src/flight/commands.ts'
import { required } from '../../src/required.ts'
import { memory } from './debris-fleet.ts'

export interface Trial {
  records: string[][]
  target: string
  inputs: { at: number; command: Command }[]
  ticks: number
}
export function trace({ records, target, inputs, ticks }: Trial) {
  const db = memory()
  for (const [key, value] of records) db.setItem(key, value)
  const world = registry(db)
  const pilot = createSession({ checkpoint: required(world.take(target)), traffic: world.traffic })
  const f = required(pilot.state.f)
  const contacts: number[] = []
  const path: number[][] = []
  pilot.subscribe((e) => {
    if (e.type === 'contact') contacts.push(e.time)
  })
  pilot.state.pause = false
  let i = 0
  for (let step = 0; step < ticks; step++) {
    while (inputs[i]?.at === step)
      if (!pilot.dispatch(inputs[i++].command)) throw Error('Unaccepted trial command')
    pilot.tick()
    path.push([f.t, f.x, f.y, f.z, f.vx, f.vy, f.vz, f.pitch, f.rate])
  }
  if (i !== inputs.length) throw Error('Unused trial command')
  return { contacts, path, stages: f.stages.length, end: f.end ?? '' }
}

// Run the same room as the browser, with a single recipient and no socket.
import { Replication } from '../../../src/cooperative/replication.ts'
import { writeBlueprint } from '../../../src/vehicle/blueprint.ts'
import { percentile } from '../launch/network.ts'
import { experiment } from './catalog.ts'
import { Scenario } from './run.ts'

import { parseArgs } from 'node:util'
const {
  positionals: [id],
  values: { ticks: duration, trigger: action, export: actor },
} = parseArgs({
  allowPositionals: true,
  options: {
    ticks: { type: 'string', default: '600' },
    trigger: { type: 'string' },
    export: { type: 'string' },
  },
})
const ticks = Number(duration)
if (!Number.isSafeInteger(ticks) || ticks < 1) throw Error('Expected a positive tick count')
const run = new Scenario(experiment(id).setup)
if (actor) {
  const ship = run.actors.get(actor)
  if (!ship) throw Error('Choose a pilot from ' + [...run.actors.keys()].join(', '))
  console.log(writeBlueprint(actor, ship.flight.config))
} else {
  const { room, host } = run
  if (action !== undefined) {
    if (
      !room.scenario ||
      !Number.isSafeInteger(Number(action)) ||
      Number(action) < 0 ||
      Number(action) >= ticks
    )
      throw Error('Expected a host action and a trigger tick inside the run')
    if (Number(action) === 0) run.trigger()
    else run.at(Number(action), () => run.trigger())
  }
  const replication = new Replication(room)
  const times: number[] = []
  let bytes = 0,
    updates = 0
  for (let i = 0; i < ticks; i++) {
    const start = performance.now()
    run.step()
    times.push(performance.now() - start)
    replication.publish(
      (m) => m === host,
      (_, msg) => {
        updates++
        bytes += Buffer.byteLength(JSON.stringify(msg))
      },
    )
  }
  console.log(
    JSON.stringify({
      id,
      ticks: room.tick,
      pilots: [...run.actors.keys()],
      updates,
      bytes,
      stepP95Ms: percentile(times, 0.95),
      bodies: room.debris.field(room.active()).size,
    }),
  )
}

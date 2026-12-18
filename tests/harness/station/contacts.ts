// Run the actual crash with one simulated recipient. Count only the pair
// notifications during the scenario hook, excluding the earlier pilot sweeps.
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import type { Released } from '../../../src/flight/separation.ts'
import { percentile } from '../launch/network.ts'
import { stationRun } from './scenario.ts'

const room = new FlightRoom(),
  host = room.join(),
  run = stationRun(room, host, 'crash')
const replication = new Replication(room)
const changed = room.debris.changed.bind(room.debris)
const notified: Released[] = []
room.debris.changed = (p) => {
  notified.push(p)
  changed(p)
}
const ids = new Map<Released, number>()
function id(p: Released) {
  const key = ids.get(p) ?? ids.size + 1
  ids.set(p, key)
  return key
}
for (const ticks of [1000, 120, 480]) {
  const times: number[] = [],
    hooks: number[] = []
  const pairs = new Set<string>()
  let count = 0,
    bytes = 0,
    puts = 0
  for (let i = 0; i < ticks; i++) {
    const start = performance.now()
    room.step(() => {
      notified.length = 0
      const hook = performance.now()
      run()
      hooks.push(performance.now() - hook)
    })
    times.push(performance.now() - start)
    // Each solved pair adds its two bodies to the change set in order.
    for (let j = 0; j < notified.length; j += 2) {
      const a = id(notified[j]),
        b = id(notified[j + 1])
      pairs.add(Math.min(a, b) + '-' + Math.max(a, b))
      count++
    }
    replication.publish(
      (m) => m === host,
      (_, msg) => {
        bytes += Buffer.byteLength(JSON.stringify(msg))
        puts += msg.debris?.put.length ?? 0
      },
    )
  }
  console.log({
    ticks,
    through: room.tick,
    count,
    distinctPairs: pairs.size,
    puts,
    bytes,
    hookP95ms: percentile(hooks, 0.95),
    physicsP95ms: percentile(times, 0.95),
  })
}

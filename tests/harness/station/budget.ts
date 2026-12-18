// Separate setup, release, flight propagation and encoded WebSocket messages.
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { required } from '../../../src/required.ts'
import { command, launch } from '../launch/mission.ts'
import { percentile } from '../launch/network.ts'
import { installStation } from './station.ts'
import { stationRun } from './scenario.ts'

function stats(samples: number[]) {
  return { medianMs: percentile(samples, 0.5), p95Ms: percentile(samples, 0.95) }
}
for (const banks of [3, 6, 16]) {
  const setup: number[] = [],
    cached: number[] = [],
    cold: number[] = []
  let templates = 0
  for (let run = -12; run < 80; run++) {
    const room = new FlightRoom(),
      owner = room.join(),
      core = launch(room, owner, true)
    const begin = performance.now()
    const station = installStation(room, owner, core, banks)
    const start = performance.now()
    for (let i = 0; i < banks; i++) station.release(run % 2 !== 0)
    const end = performance.now()
    templates = station.templates
    if (run >= 0) {
      setup.push(start - begin)
      ;(run % 2 === 0 ? cached : cold).push(end - start)
    }
  }
  console.log({
    modules: banks * 64,
    templates,
    setup: stats(setup),
    cached: stats(cached),
    cold: stats(cold),
  })
}

const room = new FlightRoom(),
  host = room.join(),
  run = stationRun(room, host, 'station')
const replication = new Replication(room)
for (const phase of ['setup', 'attached', 'separation', 'free']) {
  const steps: number[] = [],
    sends: number[] = []
  let bytes = 0,
    puts = 0
  if (phase === 'separation') command(room, host, 'triggerScenario')
  for (let i = 0; i < 300; i++) {
    const t = performance.now()
    room.step(run)
    const tick = performance.now()
    let sent = false
    replication.publish(
      (m) => m === host,
      (_, msg) => {
        bytes += Buffer.byteLength(JSON.stringify(msg))
        puts += msg.debris?.put.length ?? 0
        sent = true
      },
    )
    if (sent) sends.push(performance.now() - tick)
    steps.push(tick - t)
  }
  console.log({
    phase,
    steps: stats(steps),
    publish: stats(sends),
    bytes,
    puts,
    remaining: required(room.scenario).remaining,
  })
}

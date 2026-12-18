import { execFileSync } from 'node:child_process'
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { command, launch } from './mission.ts'
import { percentile, profiles, scenarios, scenario } from './network.ts'

function benchmark() {
  const room = new FlightRoom()
  const replication = new Replication(room)
  const crew = Array.from({ length: 8 }, () => room.join())
  for (const m of crew) launch(room, m)
  const ticks: number[] = [],
    simulation: number[] = []
  let bytes = 0,
    backlog = 0,
    maxBacklog = 0
  const cpu = process.cpuUsage()
  for (let frame = 0; frame < 3600; frame++) {
    if (frame % 30 === 0) for (const m of crew) command(room, m, 'throttle', frame % 60 ? 1 : 0.5)
    const begin = performance.now()
    room.step()
    const sim = performance.now() - begin
    replication.publish(
      () => true,
      (_, msg) => {
        bytes += Buffer.byteLength(JSON.stringify(msg))
      },
    )
    const elapsed = performance.now() - begin
    if (frame < 300) continue
    ticks.push(elapsed)
    simulation.push(sim)
    backlog = Math.max(0, backlog + elapsed - 1000 / 60)
    maxBacklog = Math.max(backlog, maxBacklog)
  }
  const used = process.cpuUsage(cpu)
  return {
    pilots: 8,
    seconds: 60,
    measuredTicks: ticks.length,
    simulationP99Ms: percentile(simulation, 0.99),
    totalP99Ms: percentile(ticks, 0.99),
    deadlineMisses: ticks.filter((v) => v > 1000 / 60).length,
    backlogMs: backlog,
    maxBacklogMs: maxBacklog,
    cpuMsPerSecond: (used.user + used.system) / 60000,
    bytesPerPilotSecond: bytes / 480,
  }
}
const room = benchmark()
const trials = scenarios.flatMap((kind) =>
  profiles.map((profile) => {
    const { cost, ...result } = scenario(kind, profile)
    return { ...result, reconciliationMs: [0.5, 0.95, 0.99].map((p) => percentile(cost, p)) }
  }),
)
console.log(
  JSON.stringify({
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    node: process.version,
    room,
    trials,
  }),
)

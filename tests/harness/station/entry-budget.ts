// Include the tick after each release. Mass properties are evaluated lazily.
import assert from 'node:assert/strict'
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { required } from '../../../src/required.ts'
import { measure } from '../../../src/flight/sim.ts'
import { command } from '../launch/mission.ts'
import { percentile } from '../launch/network.ts'
import { stationRun } from './scenario.ts'

for (const trigger of [10, 30, 60, undefined]) {
  const room = new FlightRoom(),
    pilot = room.join(),
    step = stationRun(room, pilot, 'entry')
  const f = required(room.members.get(8)?.session.state.f)
  for (let i = 0; i < 4800; i++) {
    if (trigger != null && i === trigger * 60) {
      command(room, pilot, 'triggerScenario')
    }
    room.step(step)
    if (f.end || f.capsule) {
      console.log({
        trigger,
        seconds: room.tick / 60,
        altitude: measure(f).alt,
        temperature: f.temperature,
        outcome: f.end ?? 'capsule',
        released: f.released?.length ?? 0,
      })
      break
    }
  }
}

const release: number[] = [],
  next: number[] = [],
  ordinary: number[] = []
for (let run = -5; run < 30; run++) {
  const room = new FlightRoom(),
    pilot = room.join(),
    step = stationRun(room, pilot, 'entry')
  for (let i = 0; i < 180; i++) {
    if (!i) command(room, pilot, 'triggerScenario')
    const start = performance.now()
    room.step(step)
    const elapsed = performance.now() - start
    if (run >= 0) {
      const samples = i <= 144 && i % 12 === 0 ? release : i <= 145 && i % 12 === 1 ? next : ordinary
      samples.push(elapsed)
    }
  }
  assert.equal(room.debris.field(room.active()).size, 16)
}
for (const [phase, values] of Object.entries({ release, next, ordinary }))
  console.log({
    phase,
    count: values.length,
    medianMs: percentile(values, 0.5),
    p95Ms: percentile(values, 0.95),
  })

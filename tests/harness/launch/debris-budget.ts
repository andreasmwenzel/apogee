// Eight real sessions. Synthetic, dispersed copies of the engine from the orbital crossing.
// Emit only timings, counts and one recipient's message lengths, never actual packet data.
import { setTimeout as delay } from 'node:timers/promises'
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { snapshot as checkpoint } from '../../../src/flight/session-state.ts'
import { required } from '../../../src/required.ts'
import { crossing } from './crossing.ts'
import { command, launch } from './mission.ts'

const source = crossing()
for (let i = 0; i < 180; i++) source.step()
const fragment = required(source.b.released)[0]
const now = () => performance.now()
const paced = process.argv.includes('--paced')
const events = process.argv.includes('--events')
const trace = process.argv.includes('--trace')
const ticks = 300,
  period = 1000 / 60,
  simulatedSeconds = ticks / 60
const counts = process.argv
  .slice(2)
  .filter((v) => !v.startsWith('--'))
  .map(Number)
function summary(times: number[]) {
  if (!times.length) return null
  times.sort((a, b) => a - b)
  return [
    times.reduce((a, b) => a + b, 0) / times.length,
    times[Math.floor(times.length * 0.95)],
    times[Math.floor(times.length * 0.99)],
    times.at(-1) ?? 0,
  ].map((n) => +n.toFixed(3))
}
async function trial(count: number) {
  const room = new FlightRoom(),
    rep = new Replication(room)
  let integration = 0
  const published = new Set<number>()
  const members = Array.from({ length: 8 }, () => room.join())
  const ships = members.map((member) => {
    const f = launch(room, member, true)
    // Lower bound only. Send the initial release, then assume clients retain
    // the debris independently through pilot corrections. No contacts here.
    if (events) {
      const state = member.session.state
      member.session.snapshot = () =>
        !published.has(member.id)
          ? checkpoint(state)
          : checkpoint({ ...state, f: { ...f, released: undefined } })
    }
    const tick = member.session.tick
    member.session.tick = (...args) => {
      const start = now()
      tick(...args)
      integration += now() - start
    }
    return f
  })
  for (let i = 0; i < count; i++) {
    const f = ships[i % 8],
      j = Math.floor(i / 8)
    f.released ??= []
    f.released.push({
      ...structuredClone(fragment),
      x: f.x + 12 * (j % 16),
      y: f.y + 15 * Math.floor(j / 16),
      z: 150 + (i % 11) * 8,
      vx: f.vx,
      vy: f.vy,
      vz: (i % 7) * 0.1,
      age: 0,
    })
  }
  const flight: number[] = [],
    roomWork: number[] = [],
    snapshot: number[] = [],
    json: number[] = [],
    cost: number[] = [],
    elapsed: number[] = [],
    ordinary: number[] = [],
    full: number[] = []
  let bytes = 0,
    burst = 0,
    burstMs = 0,
    late = 0,
    skips = 0
  let due = now(),
    cpu = process.cpuUsage(),
    start = due
  for (let i = -60; i < ticks; i++) {
    if (i === 0) {
      start = due = now()
      cpu = process.cpuUsage()
    }
    if (paced) {
      while (now() < due) await delay(5)
      if (now() - due > 100) {
        due = now()
        if (i >= 0) skips++
      }
    }
    const t = now()
    integration = 0
    if (i >= 0 && i % 30 === 0) for (const m of members) command(room, m, 'steer', i % 60 ? 1 : -1)
    room.step()
    const post = now()
    let stringify = 0,
      size = 0,
      sample = 0,
      hasCheckpoint = false
    rep.publish(
      () => true,
      (m, msg) => {
        const a = now(),
          n = Buffer.byteLength(JSON.stringify(msg))
        stringify += now() - a
        size += n
        if (msg.state !== undefined) {
          hasCheckpoint = true
          if (events) published.add(m.id)
        }
        if (m.id === 1) sample = n
      },
    )
    const end = now()
    if (sample && !burst) {
      burst = sample
      burstMs = end - t
    }
    if (trace && sample) console.log(JSON.stringify({ count, i, sample, hasCheckpoint }))
    if (i >= 0) {
      bytes += size
      flight.push(integration)
      roomWork.push(post - t - integration)
      snapshot.push(end - post - stringify)
      json.push(stringify)
      cost.push(end - t)
      elapsed.push(end - due)
      if (hasCheckpoint) full.push(end - t)
      else ordinary.push(end - t)
      if (end > due + period) late++
    }
    due += period
  }
  const used = process.cpuUsage(cpu),
    wall = now() - start
  if (ships.reduce((sum, f) => sum + (f.released?.length ?? 0), 0) !== count) throw Error('Unexpected loss')
  console.log(
    JSON.stringify({
      count,
      scenario: 'dispersed orbital debris without collisions',
      replication: events ? 'modeled client retention (lower bound)' : 'production',
      simulatedSeconds,
      checkpointTicks: full.length,
      initialPilotBytes: burst,
      initialRoomTickMs: +burstMs.toFixed(2),
      kBpsPerPilot: Math.round(bytes / (members.length * simulatedSeconds * 1000)),
      realtimeCorePct: +((used.user + used.system) / (simulatedSeconds * 10000)).toFixed(2),
      wallMs: +wall.toFixed(0),
      late: paced ? late : undefined,
      skips,
      flight: summary(flight),
      room: summary(roomWork),
      snapshot: summary(snapshot),
      json: summary(json),
      tick: summary(cost),
      ordinary: summary(ordinary),
      full: summary(full),
      elapsed: paced ? summary(elapsed) : undefined,
    }),
  )
}
for (const n of counts.length ? counts : [0, 32, 128, 512, 1024, 2048, 4096]) {
  if (!Number.isInteger(n) || n < 0 || n > 8192) throw Error('Expected 0–8192 bodies')
  await trial(n)
}

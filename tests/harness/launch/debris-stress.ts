// Stress production room and publication code without a socket. The field is
// injected after fracture, so its creation cost excludes fracture mechanics.
import { setTimeout as delay } from 'node:timers/promises'
import { fixture } from './debris-field.ts'
import { command } from './mission.ts'
import { required } from '../../../src/required.ts'
import { percentile } from './network.ts'

const period = 1000 / 60
const now = () => performance.now()
const round = (n: number) => +n.toFixed(2)

async function run(mode: string, count: number, rooms = 1) {
  const paced = mode === 'paced'
  const ticks = paced ? 3600 : 300
  const worlds = Array.from({ length: rooms }, fixture)
  for (const { ships, inject } of worlds) {
    if (mode === 'air')
      for (const f of ships) Object.assign(f, { y: f.b.R + 15000, vx: 400, vy: -400, orbit: false })
    if (mode !== 'burst') inject(count, mode)
  }
  const times: number[] = [],
    physics: number[] = []
  let bytes = 0,
    revisions = 0,
    largest = 0,
    late = 0,
    resets = 0,
    hits = 0
  let peak
  for (const { room } of worlds) {
    const onContact = room.onContact
    room.onContact = (a, b, first) => {
      if (first) hits++
      onContact?.(a, b, first)
    }
  }
  let due = now(),
    start = due,
    cpu = process.cpuUsage()
  for (let i = -60; i < ticks; i++) {
    if (i === 0) {
      start = due = now()
      cpu = process.cpuUsage()
    }
    if (paced) {
      while (now() < due) await delay(5)
      if (now() - due > 100) {
        due = now()
        if (i >= 0) resets++
      }
    }
    const t = now()
    let wire = 0,
      sim = 0
    for (const { room, members, ships, rep, inject, replace } of worlds) {
      const a = now()
      if (i === 0) {
        if (mode === 'stage' || mode === 'paced') for (const m of members) command(room, m, 'stage')
        if (mode === 'burst') {
          inject(count)
          command(room, members[0], 'stage')
        }
        if (mode === 'join') replace()
        if (mode === 'hit') {
          const f = ships[1],
            p = required(ships[0].released)[0]
          Object.assign(p, { x: f.x, y: f.y + 12, z: 4, vx: f.vx, vy: f.vy, vz: -120 })
        }
      }
      if (paced && i === 1800) replace()
      if (paced && i >= 0 && i % 30 === 0) for (const m of members) command(room, m, 'steer', i % 60 ? 1 : -1)
      room.step()
      sim += now() - a
      rep.publish(
        () => true,
        (m, msg) => {
          wire += Buffer.byteLength(JSON.stringify(msg))
          if (i >= 0 && m.id === 1 && msg.shapes) revisions++
        },
      )
    }
    const end = now()
    if (i >= 0) {
      bytes += wire
      times.push(end - t)
      physics.push(sim)
      if (wire > largest) {
        largest = wire
        peak = { tick: i, bytes: wire, ms: round(end - t) }
      }
      if (paced && end > due + period) late++
    }
    due += period
  }
  const used = process.cpuUsage(cpu)
  const mean = (a: number[]) => round(a.reduce((x, y) => x + y, 0) / ticks)
  console.log(
    JSON.stringify({
      mode,
      count,
      rooms,
      hits,
      revisions,
      peak,
      totalKBps: round((bytes * 60) / ticks / 1000),
      meanMs: mean(times),
      physicsMs: mean(physics),
      p99Ms: round(required(percentile(times, 0.99))),
      maxMs: round(Math.max(...times)),
      corePct: round(((used.user + used.system) * 60) / ticks / 10000),
      wallMs: round(now() - start),
      late,
      resets,
      finalPieces: worlds[0].ships.reduce((n, f) => n + (f.released?.length ?? 0), 0),
    }),
  )
}
if (process.argv.includes('--paced')) await run('paced', 1008)
else {
  for (const n of [0, 128, 1008]) await run('stage', n)
  await run('burst', 500)
  for (const mode of ['orbit', 'hit', 'expiry', 'join', 'cloud', 'air']) await run(mode, 1024)
  for (const rooms of [2, 4, 8]) await run('orbit', 512, rooms)
}

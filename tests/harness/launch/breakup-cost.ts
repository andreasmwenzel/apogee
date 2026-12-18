// Synthetic post-fracture field. Eight piloted ships, one cloud of spent
// stages. Measure room steps and 10 Hz serialization separately from a
// hypothetical all-fragment narrow phase. No sockets, TLS or GPU work.
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { launch } from './mission.ts'
import { stage } from '../../../src/flight/propulsion.ts'
import { required } from '../../../src/required.ts'
import { sweep } from '../../../src/flight/contact.ts'
import type { Released } from '../../../src/flight/separation.ts'

function cloud(n: number) {
  const room = new FlightRoom(),
    rep = new Replication(room)
  const ships = Array.from({ length: 8 }, () => launch(room, room.join(), true))
  const host = ships[0]
  stage(host)
  const piece = required(host.released)[0]
  delete host.released
  if (n)
    host.released = Array.from({ length: n }, (_, i) => ({
      ...piece,
      force: 0,
      x: host.x + ((i % 8) - 3.5) * 15,
      y: host.y + 50 + Math.floor(i / 8) * 42,
      z: host.z + 20,
      vx: host.vx,
      vy: 0,
      vz: 0,
    }))
  let bytes = 0,
    first = 0
  const costs = []
  for (let i = 0; i < 720; i++) {
    const start = performance.now()
    room.step()
    rep.publish(
      () => true,
      (_, msg) => {
        const wire = JSON.stringify(msg)
        if (i < 120) first = Math.max(first, Buffer.byteLength(wire))
        if (i >= 120) bytes += Buffer.byteLength(wire)
      },
    )
    if (i >= 120) costs.push(performance.now() - start)
  }
  const all = host.released ?? []
  if (all.length !== n) throw Error('lost bodies')
  return { n, first, ...stats(costs), kBps: Math.round(bytes / 80000), ...pairs(all) }
}
function stats(values: number[]) {
  values.sort((a, b) => a - b)
  return {
    mean: +(values.reduce((a, b) => a + b) / values.length).toFixed(3),
    p95: +values[Math.floor(values.length * 0.95)].toFixed(3),
    p99: +values[Math.floor(values.length * 0.99)].toFixed(3),
  }
}
function pairs(all: Released[]) {
  const models = all.map((p) => {
    const length = p.length - 2 * p.radius
    return {
      length,
      height: p.length,
      radius: p.radius,
      axis: { x: 0, y: 1, z: 0 },
      base: { x: 0, y: -length / 2, z: 0 },
      center: length / 2,
    }
  })
  let hits = 0
  const zero = { x: 0, y: 0, z: 0 }
  function run(cull: boolean) {
    const costs = []
    for (let k = 0; k < 240; k++) {
      const start = performance.now()
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i],
            b = all[j],
            x = b.x - a.x,
            y = b.y - a.y,
            z = b.z - a.z
          if (cull && Math.abs(x) > a.radius + b.radius) continue
          if (sweep(models[i], models[j], { x, y, z }, zero)) hits++
        }
      if (k >= 40) costs.push(performance.now() - start)
    }
    return stats(costs).mean
  }
  return { naive: run(false), culled: run(true), hits }
}
for (const n of [0, 16, 32, 64, 128]) console.log(JSON.stringify(cloud(n)))

// Separate contact stress case. Recreate the first simultaneous strike in
// a packed grid of single tanks for each timing. No broadphase or sleeping.
import { chamber, fixtures, trials } from '../chamber/model.ts'
import { stack } from '../chamber/sections.ts'
import { collisions } from '../chamber/contacts.ts'
function dense(n: number) {
  const w = chamber(trials.Rupture)
  const base = Array.from({ length: n }, (_, i) => {
    const p = stack(fixtures['T-12'], String(i), 20)
    const col = i % 8,
      row = Math.floor(i / 8)
    p.x = col * 1.49
    p.y = row * 4.94
    p.vx = (3.5 - col) * 2
    p.vy = ((n / 8 - 1) / 2 - row) * 2
    return p
  })
  const times = []
  for (let i = 0; i < 72; i++) {
    w.bodies = base.map((b) => ({ ...b }))
    w.hits.length = 0
    const start = performance.now()
    collisions(w, 0)
    if (i >= 12) times.push(performance.now() - start)
  }
  return { n, contacts: w.hits.length, ...stats(times) }
}
for (const n of [16, 32, 64, 128]) console.log(JSON.stringify(dense(n)))

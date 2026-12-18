// A virtual clock isolates transport assumptions from scheduler noise.
// Compare one observer's estimates with authoritative same-tick positions.
import { parseArgs } from 'node:util'
import { required } from '../../../src/required.ts'
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { Prediction } from '../../../src/cooperative/prediction.ts'
import { estimate, distance } from '../../../src/cooperative/model.ts'
import { Samples } from '../../../src/cooperative/wire.ts'
import { isUpdate } from '../../../src/cooperative/protocol.ts'
import { command, restart, switches } from './mission.ts'
const { values } = parseArgs({
  options: {
    players: { type: 'string', default: '8' },
    seconds: { type: 'string', default: '30' },
    latency: { type: 'string', default: '60' },
    jitter: { type: 'string', default: '10' },
    loss: { type: 'string', default: '0.005' },
    hz: { type: 'string', default: '10' },
    seed: { type: 'string', default: '42' },
    disable: { type: 'string', multiple: true },
    formation: { type: 'boolean' },
    adaptive: { type: 'boolean' },
    linear: { type: 'boolean' },
  },
})
const players = Number(values.players),
  seconds = Number(values.seconds),
  latency = Number(values.latency),
  jitter = Number(values.jitter),
  loss = Number(values.loss),
  hz = Number(values.hz)
let seed = Number(values.seed)
if (
  [values.players, values.seconds, values.latency, values.jitter, values.loss, values.hz, values.seed].some(
    (s) => !s.trim(),
  ) ||
  !Number.isInteger(players) ||
  players < 2 ||
  players > 8 ||
  !Number.isInteger(seconds) ||
  seconds < 2 ||
  seconds > 600 ||
  ![2, 5, 10, 15, 20, 30, 60].includes(hz) ||
  !(loss >= 0 && loss < 1) ||
  !(latency >= 0 && latency <= 2000) ||
  !(jitter >= 0 && jitter <= 1000) ||
  !Number.isSafeInteger(seed) ||
  values.disable?.some((name) => !switches.some((k) => k === name))
)
  throw Error('Invalid simulation arguments. See the launch lab guide.')
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
}
const delay = () => Math.max(0, Math.round((latency / 2 + (2 * random() - 1) * jitter) * 0.06))
const mission = new FlightRoom()
const replication = new Replication(mission)
const prediction = new Prediction()
const crew = Array.from({ length: players }, () => mission.join())
restart(
  mission,
  !!values.formation,
  switches.filter((k) => values.disable?.includes(k)),
)
prediction.experiment = mission.experiment
const owner = crew[0],
  flight = required(owner.session.state.f)
const queue: { due: number; wire: string }[] = []
const samples = new Samples()
let bytes = 0,
  stale = 0,
  dropped = 0,
  seq = owner.ack,
  applied = 0,
  lastDue = 0
const uplink: { wire: string; due: number }[] = []
const excluded = new Set<number>()
const outstanding = new Map<number, number>()
const errors: number[] = [],
  cost: number[] = [],
  acks: number[] = []
const ticks = 60 * seconds
for (let tick = 1; tick <= ticks; tick++) {
  if (tick % 120 === 30) {
    const input = { type: 'throttle', value: values.formation ? 0 : tick % 240 === 30 ? 0.95 : 1 }
    seq++
    if (prediction.session.state.f) prediction.apply(seq, input)
    outstanding.set(seq, tick)
    uplink.push({ wire: JSON.stringify({ seq, command: input }), due: tick + delay() })
  }
  while (uplink.length && uplink[0].due <= tick) {
    mission.input(owner, JSON.parse(required(uplink.shift()).wire))
    applied++
  }
  if (!values.formation && tick > 180)
    for (const m of crew.slice(1)) {
      const value = (tick + 17 * m.id) % 240 < 60 ? 0.65 : 1
      if (m.session.state.f?.throttle !== value) command(mission, m, 'throttle', value)
    }
  const begin = performance.now()
  mission.step()
  replication.publish(
    (m) => m === owner,
    (_, msg) => {
      const wire = JSON.stringify(msg)
      bytes += Buffer.byteLength(wire)
      if (random() < loss) dropped++
      else {
        lastDue = Math.max(lastDue, tick + delay())
        queue.push({ due: lastDue, wire })
      }
    },
    hz,
    !!values.adaptive,
  )
  cost.push(performance.now() - begin)
  while (queue.length && queue[0].due <= tick) {
    const msg: unknown = JSON.parse(required(queue.shift()).wire)
    if (!isUpdate(msg)) throw Error('Invalid update')
    prediction.receive(msg)
    for (const [seq, sent] of outstanding)
      if (seq <= msg.ack) {
        acks.push(((tick - sent) * 1000) / 60)
        outstanding.delete(seq)
      }
    samples.receive(msg)
  }
  prediction.advance(tick)
  for (const sample of samples.current.values()) {
    if (sample.id === 1 || excluded.has(sample.id)) continue
    const truth = required(crew[sample.id - 1].session.state.f)
    if (truth.end || truth.landed || truth.b.id !== sample.body) {
      excluded.add(sample.id)
      continue
    }
    const view = estimate(sample, tick / 60, values.linear ? undefined : samples.previous.get(sample.id))
    if (view.stale) stale++
    errors.push(distance(view, truth))
  }
}
function p95(samples: number[]) {
  samples.sort((a, b) => a - b)
  return samples.length ? Number(samples[Math.ceil(samples.length * 0.95) - 1].toFixed(5)) : null
}
console.log(
  JSON.stringify({
    settings: values,
    observerBytesPerSecond: Math.round(bytes / seconds),
    p95AckMs: p95(acks),
    ackCount: acks.length,
    outstanding: outstanding.size,
    applied,
    inTransit: uplink.length,
    excluded: excluded.size,
    p95ErrorM: p95(errors),
    samples: errors.length,
    stale,
    dropped,
    p95TickMs: p95(cost),
    overBudget: cost.filter((c) => c > 1000 / 60).length,
    peakM: flight.peak,
    kelvin: flight.temperature,
    ended: flight.end ?? null,
  }),
)

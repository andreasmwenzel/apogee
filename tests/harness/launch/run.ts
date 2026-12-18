// A virtual clock isolates transport assumptions from scheduler noise.
// Compare one observer's estimates with authoritative same-tick positions.
import { parseArgs } from 'node:util'
import { required } from '../../../src/required.ts'
import { Mission, pilot, apply, estimate, distance, switches } from '../../../src/cooperative/model.ts'
import { Feed, Samples, packet, type Packet } from '../../../src/cooperative/wire.ts'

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
const mission = new Mission()
for (let id = 1; id <= players; id++) mission.pilots.set(id, pilot(id))
mission.reset(
  !!values.formation,
  switches.filter((k) => values.disable?.includes(k)),
)
const owner = required(mission.pilots.get(1))
const queue: { due: number; msg: Packet }[] = []
const feed = new Feed(),
  samples = new Samples()
let bytes = 0,
  stale = 0,
  dropped = 0,
  ack = 0,
  applied = 0,
  lastDue = 0
const uplink: { sent: number; due: number }[] = []
const excluded = new Set<number>()
const outstanding = new Set<number>()
const errors: number[] = [],
  cost: number[] = [],
  acks: number[] = []
const ticks = 60 * seconds
for (let tick = 1; tick <= ticks; tick++) {
  if (tick % 120 === 30) {
    outstanding.add(tick)
    uplink.push({ sent: tick, due: tick + delay() })
  }
  while (uplink.length && uplink[0].due <= tick) {
    const { sent } = required(uplink.shift())
    applied++
    apply(owner, {
      seq: sent,
      steer: 0,
      throttle: values.formation ? 0 : sent % 240 === 30 ? 0.95 : 1,
      stage: false,
    })
  }
  // Vary burn timing independently on the seven remote ships.
  if (!values.formation)
    for (const p of mission.pilots.values())
      if (p !== owner && tick > 180) p.f.throttle = (tick + 17 * p.id) % 240 < 60 ? 0.65 : 1
  const begin = performance.now()
  mission.frame()
  if (tick % (60 / hz) === 0) {
    const full = tick === 60 / hz || tick % 60 === 0 || owner.ack !== ack
    ack = owner.ack
    const msg = packet(mission, owner, 1, 1, full)
    if (values.adaptive) feed.thin(msg)
    const wire = JSON.stringify(msg)
    bytes += Buffer.byteLength(wire)
    if (random() < loss) dropped++
    else {
      lastDue = Math.max(lastDue, tick + delay())
      queue.push({ due: lastDue, msg })
    }
  }
  cost.push(performance.now() - begin)
  while (queue.length && queue[0].due <= tick) {
    const { msg } = required(queue.shift())
    for (const seq of outstanding)
      if (seq <= msg.ack) {
        acks.push(((tick - seq) * 1000) / 60)
        outstanding.delete(seq)
      }
    samples.receive(msg)
  }
  for (const sample of samples.current.values()) {
    if (sample.id === 1 || excluded.has(sample.id)) continue
    const truth = required(mission.pilots.get(sample.id)).f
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
    peakM: owner.f.peak,
    kelvin: owner.f.temperature,
    ended: owner.f.end ?? null,
  }),
)

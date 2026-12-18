import { pilotSnapshot } from '../../../src/cooperative/session.ts'
import { localScale } from '../../../src/world/ground.ts'
import { geometry } from '../../../src/vehicle/assembly.ts'
import { measure, noseDirection, type Flight } from '../../../src/flight/sim.ts'
import assert from 'node:assert/strict'
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Prediction } from '../../../src/cooperative/prediction.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { isUpdate } from '../../../src/cooperative/protocol.ts'
import { distance, estimate, track, type Track } from '../../../src/cooperative/model.ts'
import { Samples } from '../../../src/cooperative/wire.ts'
import { required } from '../../../src/required.ts'
import { design } from '../../../src/vehicle/parts.ts'
import { command, launch } from './mission.ts'

export const profiles = [
  { name: 'local', latency: 0, jitter: 0, stall: 0 },
  { name: 'good', latency: 40, jitter: 5, stall: 0 },
  { name: 'remote', latency: 120, jitter: 20, stall: 0 },
  { name: 'poor', latency: 250, jitter: 50, stall: 500 },
  { name: 'interrupted', latency: 150, jitter: 30, stall: 2000 },
]
export const scenarios = [
  'group',
  'staggered',
  'stage',
  'burst',
  'warp',
  'boundary',
  'formation',
  'contact',
  'breakup',
  'replacement',
  'departure',
] as const
export type Scenario = (typeof scenarios)[number]
type Profile = (typeof profiles)[number]
export type Event = { input: number; type: string; value?: number } | { packet: string } | { advance: number }
export function replay(client: Prediction, event: Event) {
  if ('advance' in event) client.advance(event.advance)
  else if ('input' in event) assert.ok(client.apply(event.input, { type: event.type, value: event.value }))
  else {
    const msg: unknown = JSON.parse(event.packet)
    assert.ok(isUpdate(msg))
    return client.receive(msg)
  }
  return 0
}
export function percentile(values: number[], fraction: number) {
  if (!values.length) return null
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]
}
// Both directions share an outage. A message held up in transit also
// delays all later messages on its connection, as with a WebSocket.
function link(profile: Profile, random: () => number) {
  const queue: { at: number; wire: string }[] = []
  return {
    send(frame: number, wire: string) {
      let at =
        frame + Math.max(0, Math.round((profile.latency / 2 + profile.jitter * (random() * 2 - 1)) * 0.06))
      if (at >= 42) at = Math.max(at, 42 + profile.stall * 0.06)
      queue.push({ at: Math.max(queue.at(-1)?.at ?? 0, at), wire })
    },
    deliver(frame: number, apply: (wire: string) => void) {
      while (queue.length && queue[0].at <= frame) apply(required(queue.shift()).wire)
    },
  }
}
export function scenario(kind: Scenario, profile: Profile, seed = 42, trace?: Event[]) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const room = new FlightRoom(),
    rep = new Replication(room)
  const host = room.join(),
    guest = room.join()
  const orbit = ['formation', 'contact', 'breakup', 'boundary'].includes(kind)
  if (kind === 'group') {
    for (const p of [host, guest]) command(room, p, 'ready', design())
    command(room, host, 'launchTogether')
  } else {
    launch(room, guest, orbit)
    if (kind !== 'staggered') launch(room, host, orbit)
  }
  const a = required(guest.session.state.f),
    b = host.session.state.f
  if ((kind === 'contact' || kind === 'breakup') && b) {
    const speed = kind === 'breakup' ? 5 : 2
    const start = kind === 'breakup' ? 8 : 5.8
    Object.assign(b, { x: -start, y: a.y, vy: 0, vx: a.vx + speed })
    Object.assign(a, { x: start, vy: 0, vx: a.vx - speed })
  }
  if (kind === 'boundary' && b) {
    Object.assign(b, { x: 0, y: b.b.soi - 1, vx: 0, vy: 5000 })
    command(room, host, 'rate', 10)
  }
  // The breakup fixture loses everything below the pod. Its base jumps by
  // the discarded stack length. Measure the same physical point on both
  // sides of that discontinuity, including while the packet is in flight.
  const layout = geometry(a.config)
  const capsuleHeight = geometry(a.config, 0).height
  function reference(p: Track | Flight) {
    if (kind !== 'breakup') return p
    const pose = 'b' in p ? p : { ...p, b: a.b, yaw: p.yaw ?? 0 }
    const m = measure(pose)
    const axis = noseDirection(pose, m)
    const pod = 'b' in p ? p.capsule : p.stages === 1
    const half = (pod ? capsuleHeight : layout.height) / (2 * localScale)
    return {
      x: p.x + half * (m.ux + axis.x),
      y: p.y + half * (m.uy + axis.y),
      z: p.z + half * (m.uz + axis.z),
    }
  }
  const prediction = new Prediction(),
    samples = new Samples()
  const up = link(profile, random),
    down = link(profile, random)
  // A delayed warp stop can temporarily put the prediction ahead of the
  // server. Keep the displayed samples until the authority reaches that tick.
  const observations: {
    frame: number
    tick: number
    own: Track
    peer?: ReturnType<typeof estimate>
    pending: number
  }[] = []
  const history = new Map<number, Track[]>()
  const checkpoints = new Map<number, string>()
  const fresh: number[] = []
  let missing = 0,
    unmatched = 0,
    lastDivergence = 0,
    seq = guest.ack
  const local: number[] = [],
    remote: number[] = [],
    relative: number[] = [],
    corrections: number[] = [],
    cost: number[] = []
  let bytes = 0,
    stale = 0,
    contacts = 0,
    replayed = 0,
    maxPending = 0,
    ackFrames: number | undefined,
    received = 0,
    at = 0,
    rate = 1
  let lastHost = 0,
    stage = 0,
    finalTick = 0
  const apply = (event: Event) => {
    trace?.push(event)
    return replay(prediction, event)
  }
  function receive(wire: string, frame: number) {
    const msg: unknown = JSON.parse(wire)
    assert.ok(isUpdate(msg))
    samples.receive(msg)
    if (msg.contacts) contacts++
    lastHost = msg.host
    received = frame
    at = msg.tick
    rate = msg.rate
    // Compare positions at the same instant. Advancing to a newer checkpoint
    // here affects only the discarded prediction, never the corrected state.
    if (msg.state && msg.tick > prediction.tick) apply({ advance: msg.tick })
    const before = prediction.session.state.f,
      oldTick = prediction.tick
    const start = performance.now()
    replayed += apply({ packet: wire })
    if (msg.state) cost.push(performance.now() - start)
    const after = prediction.session.state.f
    if (msg.state && before && after && oldTick === prediction.tick && before.b.id === after.b.id)
      corrections.push(distance(reference(before), reference(after)))
    if (stage && msg.ack >= stage && ackFrames === undefined) ackFrames = frame - 45
  }
  for (let frame = 1; frame <= 240; frame++) {
    if (frame === 30 && kind === 'staggered') launch(room, host)
    if (frame === 36 && kind === 'warp') command(room, host, 'rate', 4)
    if (frame === 60 && kind === 'warp') command(room, host, 'rate', 1)
    function input(type: string, value?: number) {
      apply({ input: ++seq, type, value })
      up.send(frame, JSON.stringify({ seq, command: { type, value } }))
    }
    if (kind === 'burst' && frame === 43) input('throttle', 0.8)
    if (kind === 'burst' && frame === 44) input('steer', 1)
    if (frame === 45 && ['stage', 'warp', 'burst'].includes(kind)) {
      input('stage')
      stage = seq
    }
    if (kind === 'burst' && frame === 46) input('steer', 0)
    if (frame === 55 && kind === 'replacement') {
      command(room, host, 'retire')
      launch(room, host)
    }
    if (frame === 55 && kind === 'departure') room.leave(host.id)
    up.deliver(frame, (wire) => room.input(guest, JSON.parse(wire)))
    room.step(() =>
      history.set(
        room.tick,
        room.active().map((p) => track(p)),
      ),
    )
    if (frame >= 209 && frame < 240)
      checkpoints.set(room.tick, JSON.stringify(pilotSnapshot(guest.session.state)))
    rep.publish(
      (m) => m === guest,
      (_, msg) => {
        const wire = JSON.stringify(msg)
        bytes += Buffer.byteLength(wire)
        down.send(frame, wire)
      },
    )
    down.deliver(frame, (wire) => receive(wire, frame))
    if (!received) continue
    const elapsed = frame - received
    apply({ advance: prediction.target(at, (elapsed * 1000) / 60, rate) })
    if (frame === 233) {
      assert.equal(prediction.outstanding, 0)
      assert.deepEqual(
        JSON.parse(JSON.stringify(pilotSnapshot(prediction.session.state))),
        JSON.parse(required(checkpoints.get(prediction.tick))),
      )
    }
    maxPending = Math.max(maxPending, prediction.outstanding)
    const sample = samples.current.get(host.id)
    observations.push({
      frame,
      tick: prediction.tick,
      pending: prediction.outstanding,
      own: track({
        id: guest.id,
        vessel: required(prediction.vessel),
        f: required(prediction.session.state.f),
      }),
      peer:
        sample &&
        estimate(sample, prediction.tick / 60, samples.previous.get(host.id), (elapsed * 1000) / 60),
    })
  }
  for (const { frame, tick, own, peer: view, pending } of observations) {
    const poses = history.get(tick)
    const actual = poses?.find((p) => p.id === guest.id)
    if (!actual || actual.body !== own.body) {
      missing++
      continue
    }
    const error = distance(reference(own), reference(actual))
    local.push(error)
    if (error > 1e-6 || pending) lastDivergence = frame
    const other = poses?.find((p) => p.id === host.id)
    if (!view || !other || view.vessel !== other.vessel || view.body !== other.body) {
      if (view || other) unmatched++
      continue
    }
    if (view.stale) stale++
    else fresh.push(distance(reference(view), reference(other)))
    remote.push(distance(reference(view), reference(other)))
    if (actual.body === other.body)
      relative.push(
        Math.hypot(
          view.vx - own.vx - (other.vx - actual.vx),
          view.vy - own.vy - (other.vy - actual.vy),
          view.vz - own.vz - (other.vz - actual.vz),
        ),
      )
  }
  finalTick = room.tick
  down.deliver(Infinity, (wire) => receive(wire, 240))
  assert.equal(prediction.outstanding, 0)
  assert.equal(prediction.tick, finalTick)
  assert.deepEqual(
    JSON.parse(JSON.stringify(pilotSnapshot(prediction.session.state))),
    JSON.parse(JSON.stringify(pilotSnapshot(guest.session.state))),
  )
  if (stage) {
    assert.equal(a.stages.length, 2)
    assert.ok(ackFrames !== undefined)
  }
  if (kind === 'contact' || kind === 'breakup') {
    assert.ok(contacts)
    assert.equal(!!a.wreck, kind === 'breakup')
  }
  if (kind === 'departure') assert.equal(lastHost, guest.id)
  if (kind === 'replacement') assert.equal(samples.current.get(host.id)?.vessel, host.vessel)
  if (kind === 'boundary') assert.match(room.reason, /boundary/)
  assert.ok(local.length && remote.length)
  return {
    authoritative: trace ? pilotSnapshot(guest.session.state) : undefined,
    kind,
    profile: profile.name,
    localSamples: local.length,
    remoteSamples: remote.length,
    missing,
    unmatched,
    lastDivergence,
    freshP95: percentile(fresh, 0.95),
    localP95: percentile(local, 0.95),
    remoteP95: percentile(remote, 0.95),
    relativeVelocityP95: percentile(relative, 0.95),
    maxCorrection: Math.max(0, ...corrections),
    staleMs: (stale * 1000) / 60,
    bytesPerSecond: bytes / 4,
    maxPending,
    replayed,
    ackMs: ((ackFrames ?? 0) * 1000) / 60,
    contacts,
    finalTick,
    cost,
  }
}

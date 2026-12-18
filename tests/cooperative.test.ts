import { Prediction } from '../src/cooperative/prediction.ts'
import { restitution } from '../src/flight/impulse.ts'
import { available, allowed, isUpdate } from '../src/cooperative/protocol.ts'
import { Samples } from '../src/cooperative/wire.ts'
import { pads } from '../src/cooperative/pads.ts'
import { groundPoint } from '../src/world/ground.ts'
import { terrainAt } from '../src/world/surface.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FlightRoom, type Member } from '../src/cooperative/room.ts'
import { Replication } from '../src/cooperative/replication.ts'
import { design } from '../src/vehicle/parts.ts'
import { required } from '../src/required.ts'
import { measure } from '../src/flight/sim.ts'

class TestRoom extends FlightRoom {
  replication = new Replication(this)
  inbox = new Map<Member, string[]>()
  blocked = new Set<Member>()
  override step() {
    super.step()
    this.replication.publish(
      (m) => !this.blocked.has(m),
      (m, msg) => required(this.inbox.get(m)).push(JSON.stringify(msg)),
    )
  }
}
function member(room: TestRoom) {
  const out: string[] = []
  const peer = room.join()
  room.inbox.set(peer, out)
  const command = (type: string, value?: unknown) =>
    room.input(peer, { seq: peer.ack + 1, command: { type, value } })
  return {
    peer,
    out,
    command,
    backlog: (bytes: number) => {
      if (bytes) room.blocked.add(peer)
      else room.blocked.delete(peer)
    },
    launch: () => command('launch', { site: 2, config: design() }),
  }
}
await test('flight rooms isolate clocks, designs and control authority across eight staggered launches', () => {
  const room = new TestRoom(),
    other = new TestRoom()
  const crew = Array.from({ length: 8 }, () => member(room))
  const [host, guest] = crew
  for (const p of crew) {
    p.launch()
    room.step()
  }
  for (let i = 0; i < 600; i++) room.step()
  for (const { peer } of crew) {
    const f = required(peer.session.state.f)
    assert.ok(!f.end && measure(f).alt > 100)
    assert.ok(Math.abs(peer.session.state.epoch + f.t - room.tick / 60) < 1e-6)
  }
  guest.command('rate', 4)
  assert.equal(room.rate, 1)
  host.command('rate', 2)
  room.step()
  assert.equal(room.tick, 610)
  assert.equal(other.tick, 0)
  guest.command('throttle', 0)
  room.input(guest.peer, { seq: guest.peer.ack, command: { type: 'throttle', value: 1 } })
  assert.equal(guest.peer.session.state.f?.throttle, 0)
  assert.equal(host.peer.session.state.f?.throttle, 1)
  guest.command('rate', 1)
  assert.equal(room.rate, 2)
  host.command('rate', 10)
  room.step()
  assert.equal(room.rate, 1)
  assert.match(room.reason, /thrust/)
  guest.command('retire')
  assert.equal(room.active().length, 7)
  room.leave(host.peer.id)
  assert.equal(room.host, guest.peer.id)
})
await test('staging refreshes peer geometry while ordinary steering only checkpoints the owner', () => {
  const room = new TestRoom()
  const a = member(room),
    b = member(room)
  a.launch()
  b.launch()
  function publish() {
    for (let i = 0; i < 6; i++) room.step()
  }
  publish()
  assert.match(required(b.out.at(-1)), /"shapes"/)
  a.command('steer', 1)
  publish()
  assert.doesNotMatch(required(b.out.at(-1)), /"shapes"|"state"/)
  assert.match(required(a.out.at(-1)), /"state"/)
  a.command('stage')
  publish()
  assert.match(required(b.out.at(-1)), /"shapes"/)
  const f = required(a.peer.session.state.f)
  assert.equal(f.stages.length, 2)
  assert.equal(b.peer.session.state.f?.stages.length, 3)
})
await test('a pilot can request a shared warp stop on a real maneuver without executing it', () => {
  const room = new TestRoom(),
    host = member(room),
    guest = member(room)
  guest.launch()
  const f = required(guest.peer.session.state.f)
  Object.assign(f, { x: 0, y: f.b.R + 200000, z: 0, vy: 0, vz: 0, throttle: 0, orbit: true })
  f.vx = measure(f).circular
  guest.command('node')
  const node = required(f.node)
  node.at = 0.1
  guest.command('stop')
  host.command('rate', 10)
  room.step()
  assert.equal(room.rate, 1)
  assert.match(room.reason, /maneuver/)
  room.step()
  assert.equal(guest.peer.stop, false)
  assert.ok(!node.armed)
})

await test('only the host can ignite the ready group, on separate pads at a single epoch', () => {
  const room = new TestRoom()
  const crew = pads.map(() => member(room))
  const [host, guest, other] = crew
  host.command('ready', design())
  guest.command('ready', design())
  other.command('ready', design())
  other.command('ready', null)
  for (let i = 0; i < 60; i++) room.step()
  assert.equal(room.active().length, 0)
  const preview = required(host.out.find((data) => data.includes('"shapes"')))
  assert.match(preview, /"ready":\[1,2\]/)
  assert.match(preview, /"shapes":\[\{"id":2,/)
  guest.command('launchTogether')
  assert.equal(room.active().length, 0)
  host.command('launchTogether')
  assert.equal(room.active().length, 2)
  assert.equal(other.peer.session.state.f, null)
  for (const p of crew.slice(2)) p.command('ready', design())
  host.command('launchTogether')
  assert.equal(room.active().length, 8)
  for (const p of crew) {
    const { epoch, f } = p.peer.session.state
    assert.equal(epoch, 1)
    assert.equal(p.peer.ready, undefined)
    assert.ok(f)
    const pad = pads[p.peer.id - 1]
    assert.ok(Math.abs(groundPoint(f).x - pad.x) < 1e-7)
    assert.ok(Math.abs(measure(f).alt - terrainAt(f.b, measure(f), 0) - 1) < 1e-7)
  }
  room.step()
  for (const p of crew) assert.equal(p.peer.session.state.f?.t, 1 / 60)
})

await test('invalid drafts cannot join and independent launch consumes readiness', () => {
  const room = new TestRoom()
  const host = member(room)
  host.command('ready', {})
  assert.equal(host.peer.ready, undefined)
  host.command('ready', design())
  const submitted = host.peer.ready
  host.command('ready', design({ paint: 4 }))
  assert.equal(host.peer.ready, submitted)
  host.launch()
  assert.equal(host.peer.ready, undefined)
  assert.equal(room.active().length, 1)
  host.command('ready', design())
  assert.equal(host.peer.ready, undefined)
})

await test('proximity interrupts warp and the server rebounds approaching pilots', () => {
  const room = new TestRoom()
  const crew = [member(room), member(room)]
  const [a, b] = [1, -1].map((sign, i) => {
    const pilot = crew[i]
    pilot.launch()
    const f = required(pilot.peer.session.state.f)
    Object.assign(f, { x: -sign * 60, y: f.b.R + 200000, z: 0, vy: 0, vz: 0, orbit: true, throttle: 0 })
    f.vx = measure(f).circular + sign * 5
    return f
  })
  room.rate = 10
  while (room.tick < 600) room.step()
  assert.equal(room.rate, 1)
  assert.match(room.reason, /collision course/)
  room.rate = 4
  let closing = a.vx - b.vx
  while (room.tick < 720 && room.rate === 4) {
    closing = a.vx - b.vx
    room.step()
  }
  assert.equal(room.rate, 1)
  assert.match(room.reason, /contact/)
  for (const p of crew) {
    const packet = required(p.out.find((data) => data.includes('"contacts"')))
    assert.match(packet, /"contacts":\[1,2\]/)
    assert.match(packet, /"state":/)
    assert.match(packet, /"rate":1/)
  }
  assert.ok(a.x < b.x)
  assert.ok(Math.abs(b.vx - a.vx - closing * restitution) < 0.02)
  const gap = b.x - a.x
  for (let i = 0; i < 360; i++) room.step()
  assert.ok(b.x - a.x > gap && !a.end && !b.end && !a.docked && !b.docked)
  assert.ok(Math.abs(b.x - a.x - gap - 6 * closing * restitution) < 0.2)
})

await test('sustained contact uses the regular cadence and survives a blocked socket', () => {
  const room = new TestRoom()
  const crew = [member(room), member(room)]
  for (const p of crew) p.launch()
  const [a, b] = crew.map((p) => required(p.peer.session.state.f))
  crew[1].backlog(300000)
  for (let i = 0; i < 60; i++) {
    for (const f of [a, b])
      Object.assign(f, {
        x: f === a ? -2 : 2,
        y: f.b.R + 200000,
        z: 0,
        vx: 2100 + (f === a ? 1 : -1) * (1 + i / 100),
        vy: 0,
        vz: 0,
        orbit: true,
        throttle: 0,
      })
    room.step()
    assert.ok(b.vx > a.vx)
  }
  assert.equal(crew[0].out.length, 11)
  assert.equal(new Set(crew[0].out.map((s) => required(s.match(/"reason":"[^"]*"/)?.[0]))).size, 1)
  assert.equal(crew[1].out.length, 0)
  crew[1].backlog(0)
  b.x += 500
  for (let i = 0; i < 6; i++) room.step()
  const recovery = required(crew[1].out[0])
  assert.match(recovery, /"contacts":\[1,2\]/)
  assert.match(recovery, /"state":/)
})

await test('mode permissions match the flight commands offered to host and guest', () => {
  const common = [
    'launch',
    'steer',
    'trim',
    'bank',
    'yaw',
    'throttle',
    'stage',
    'stageLock',
    'staging',
    'hold',
    'wheels',
    'rcs',
    'slide',
    'heave',
    'surge',
    'gear',
    'node',
    'removeNode',
    'appendNode',
    'circularize',
    'flyNode',
    'finishBurn',
    'execute',
    'disarm',
    'relaunch',
  ]
  const solo = [
    'dock',
    'refuel',
    'undock',
    'eva',
    'fieldTrip',
    'pause',
    'sample',
    'jump',
    'lift',
    'untarget',
    'refillPack',
  ]
  for (const type of [...common, ...solo]) {
    assert.ok(available(undefined, type))
    for (const host of [true, false]) assert.equal(available({ host }, type), common.includes(type), type)
    assert.equal(allowed({ type }), common.includes(type))
  }
  assert.ok(available({ host: true }, 'warp'))
  assert.ok(!available({ host: false }, 'warp'))
})
await test('a shared pilot can track a manual burn without arming automatic execution', () => {
  const room = new TestRoom(),
    p = member(room)
  p.launch()
  const f = required(p.peer.session.state.f)
  Object.assign(f, { x: 0, y: f.b.R + 200000, z: 0, vy: 0, vz: 0, throttle: 0, orbit: true })
  f.vx = measure(f).circular
  p.command('node')
  p.command('node', { axis: 'prograde', amount: 10 })
  assert.ok(!f.node?.armed)
  required(f.node).at = 0.051
  p.command('flyNode')
  assert.ok(f.node?.tracking)
  for (let i = 0; i < 60; i++) room.step()
  assert.ok(f.manualBurn)
  assert.ok(Math.abs(f.t - 1) < 1e-9)
})
await test('replacing an identical rocket between packets discards the previous trajectory', () => {
  const room = new TestRoom(),
    observer = member(room),
    pilot = member(room),
    samples = new Samples()
  const ids = new Set<number>()
  for (let i = 0; i < 12; i++) {
    pilot.launch()
    for (let j = 0; j < 12; j++) room.step()
    const [first, second] = observer.out.splice(0)
    const initial: unknown = JSON.parse(first)
    assert.ok(isUpdate(initial))
    samples.receive(initial)
    assert.ok(!samples.previous.has(2))
    const next: unknown = JSON.parse(second)
    assert.ok(isUpdate(next))
    samples.receive(next)
    assert.ok(samples.previous.has(2))
    ids.add(required(samples.current.get(2)).vessel)
    pilot.command('retire')
  }
  assert.equal(ids.size, 12)
})

await test('publication cadence and blocked recipients cannot change an eight-ship mission', () => {
  function run(hz: number, blocked = false) {
    const room = new FlightRoom()
    const replication = hz ? new Replication(room) : undefined
    const pilots = pads.map(() => room.join())
    for (const m of pilots) room.input(m, { seq: 1, command: { type: 'ready', value: design() } })
    room.input(pilots[0], { seq: 2, command: { type: 'launchTogether' } })
    let published = 0
    for (let i = 0; i < 120; i++) {
      if (i === 30) room.input(pilots[0], { seq: 3, command: { type: 'rate', value: 2 } })
      if (i === 50) room.input(pilots[1], { seq: 2, command: { type: 'stage' } })
      room.step()
      replication?.publish(
        () => !blocked,
        (_, msg) => {
          JSON.stringify(msg)
          published++
        },
        hz,
      )
    }
    assert.equal(published > 0, !!hz && !blocked)
    return { tick: room.tick, rate: room.rate, states: pilots.map((m) => m.session.snapshot()) }
  }
  const expected = run(0)
  for (const hz of [5, 10, 30]) assert.deepEqual(run(hz), expected)
  assert.deepEqual(run(10, true), expected)
})

await test('a guest can cancel and fly a chained automatic plan on the host clock', () => {
  const room = new TestRoom()
  const host = member(room)
  const guest = member(room)
  host.launch()
  guest.launch()
  const { session } = guest.peer
  const f = required(session.state.f)
  Object.assign(f, { x: 0, y: f.b.R + 200000, z: 0, vy: 0, vz: 0, throttle: 0, orbit: true })
  f.vx = measure(f).circular
  const burns: number[] = []
  session.subscribe((e) => {
    if (e.type === 'burn') burns.push(e.time)
  })
  guest.command('node', { axis: 'prograde', amount: 10 })
  guest.command('execute')
  assert.ok(f.node?.armed)
  assert.equal(session.state.warp, 1)
  guest.command('disarm')
  assert.equal(f.node.armed, false)
  guest.command('node', { axis: 'eta', amount: 6.013 })
  guest.command('appendNode')
  guest.command('node', { axis: 'prograde', amount: 5 })
  guest.command('node', { axis: 'eta', amount: 7.011 })
  host.command('rate', 4)
  room.step()
  const packet: unknown = JSON.parse(required(guest.out.shift()))
  assert.ok(isUpdate(packet) && packet.state)
  const prediction = new Prediction()
  prediction.receive(packet)
  assert.ok(prediction.apply(guest.peer.ack + 1, { type: 'execute' }))
  guest.command('execute')
  const fuel = f.stages[0].fuel
  for (let i = 0; i < 200; i++) {
    room.step()
    prediction.advance(room.tick)
    assert.equal(room.rate, 4)
    assert.equal(session.state.warp, 1)
    assert.ok(Math.abs(f.t - room.tick / 60) < 1e-9)
    assert.equal(prediction.session.state.f?.t, f.t)
  }
  assert.deepEqual(burns, [6.013, 6.013 + 7.011])
  assert.ok(f.stages[0].fuel < fuel)
  assert.equal(f.node, undefined)
  assert.equal(prediction.session.state.f?.stages[0].fuel, f.stages[0].fuel)
  assert.ok(Math.abs(required(host.peer.session.state.f).t - f.t) < 1e-9)
})
await test('a fatal shared strike sends the destroyed pilot an impact cue and the lost part', () => {
  const room = new TestRoom()
  const crew = [member(room), member(room)]
  for (const [i, p] of crew.entries()) {
    p.launch()
    const f = required(p.peer.session.state.f)
    const sign = i ? 1 : -1
    Object.assign(f, {
      x: sign * 4.4,
      y: f.b.R + 200000,
      z: 0,
      vy: 0,
      vz: 0,
      vx: -sign * 180,
      throttle: 0,
      capsule: true,
    })
  }
  room.step()
  for (const p of crew) {
    assert.equal(p.peer.session.state.f?.end, 'Impact')
    const packet = required(p.out.find((data) => data.includes('"contacts"')))
    assert.match(packet, /"impact"/)
    assert.match(packet, /destroyed/)
  }
})

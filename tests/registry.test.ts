import { contactHull } from '../src/flight/contact.ts'
import { rotateBody } from '../src/flight/rcs.ts'
import { FlightRoom } from '../src/cooperative/room.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { replaySnapshot, registry, vesselMode } from '../src/fleet/registry.ts'
import { position, measure, start, stats } from '../src/flight/sim.ts'
import { design } from '../src/vehicle/parts.ts'
import { coast, period } from '../src/flight/maneuvers.ts'
import { pump, rendezvousPlans, separation, tankLevels } from '../src/fleet/rendezvous.ts'

function orbit() {
  const session = createSession()
  const f = start(session.state.bodies, 2, design(), false)
  session.state.f = f
  f.throttle = 0
  f.y += 95000
  f.vx = measure(f).circular * 1.02
  f.vy = 12
  session.tick()
  assert.equal(vesselMode(f), 'coast')
  return session
}

function storage() {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    getItem: (k: string) => data.get(k) ?? null,
  }
}

await test('saved orbits and map markers follow the same clock across a reload', () => {
  const db = storage()
  db.setItem('apogee-vessel-v1-broken', '{')
  const world = registry(db)
  const first = orbit()
  world.begin('Outrider', first)
  assert.ok(world.active)
  const id = world.active.id
  world.park(first)
  const second = orbit()
  world.begin('Pathfinder', second)
  assert.ok(second.state.f && first.state.f)
  second.state.f.t += 3600
  const expected = world.objects(second.state.bodies)[0].at(second.state.f.t)
  world.park(second)
  const reloaded = registry(db)
  const restored = reloaded.take(id)
  assert.ok(restored && reloaded.active)
  assert.equal(restored.flight.t, expected.t)
  assert.equal(restored.flight.x, expected.x)
  assert.deepEqual(restored.flight.stages, first.state.f.stages)
  assert.equal(restored.pause, true)
  assert.equal(reloaded.active.history[0].checkpoint?.flight.t, first.state.f.t)
  reloaded.park(createSession({ checkpoint: restored }), 'retired')
  assert.equal(reloaded.take(id), undefined)
  assert.equal(reloaded.fleet.length, 1)
  assert.equal(reloaded.entries.length, 2)
})

await test('legacy vessels keep their canopy while a corrupt neighbour stays untouched', () => {
  const db = storage()
  const world = registry(db)
  const mission = orbit()
  world.begin('Pioneer', mission)
  world.park(mission)
  const [saved] = world.entries
  const { flight } = saved.checkpoint
  delete flight.chutes
  delete flight.parachute
  delete flight.podSeparator
  delete flight.chuteDeployed
  db.setItem('apogee-vessel-v1-' + saved.id, JSON.stringify(saved))
  const bad = JSON.stringify({
    ...saved,
    id: 'bad',
    checkpoint: { ...saved.checkpoint, flight: { ...flight, stages: [{}] } },
  })
  db.setItem('apogee-vessel-v1-bad', bad)
  const restored = registry(db)
  assert.deepEqual(
    restored.entries.map((v) => v.id),
    [saved.id],
  )
  const [marker] = restored.objects(mission.state.bodies)
  const f = marker.at(0)
  assert.ok(f.parachute && f.podSeparator)
  assert.equal(f.chutes.length, 1)
  assert.equal(db.getItem('apogee-vessel-v1-bad'), bad)
})

await test('a fuel transfer updates the existing map marker and persists on reload', () => {
  const db = storage()
  const world = registry(db)
  const target = orbit()
  assert.ok(target.state.f)
  target.state.f.stages[0].fuel -= 100
  world.begin('Receiver', target)
  world.park(target)
  const donor = orbit()
  assert.ok(donor.state.f)
  world.begin('Donor', donor)
  const [marker] = world.objects(donor.state.bodies)
  const t = donor.state.f.t
  const before = tankLevels(marker.at(t)).fuel
  assert.equal(world.transfer(donor, marker.id, true, 50), 50)
  assert.equal(tankLevels(marker.at(t)).fuel, before + 50)
  const restored = registry(db).take(marker.id)
  assert.ok(restored)
  assert.equal(tankLevels(restored.flight).fuel, before + 50)
})

await test('a transfer fills attached tanks without creating fuel or exceeding capacity', () => {
  const a = {
    stages: [
      { fuel: 1, full: 5 },
      { fuel: 4, full: 4 },
    ],
  }
  const b = {
    stages: [
      { fuel: 2, full: 4 },
      { fuel: 0, full: 1 },
    ],
  }
  assert.equal(pump(a, b, 5), 3)
  assert.equal(tankLevels(b).fuel, 5)
  assert.equal(tankLevels(a).fuel, 2)
  assert.equal(pump(b, a, 9), 5)
  assert.equal(tankLevels(a).fuel, 7)
  assert.equal(pump(a, b, -5), 0)
})

await test('economy and fast intercepts match an inclined orbit and charge the predicted fuel', () => {
  for (const index of [0, 1]) {
    const session = orbit()
    const f = session.state.f
    assert.ok(f)
    const target = coast({ ...f, vz: 115 }, 188)
    const plans = rendezvousPlans(f, target)
    assert.ok(plans[0].eta > plans[1].eta)
    assert.ok(plans[0].dv < plans[1].dv)
    const before = stats(f.stages).dv
    const t = f.t
    f.node = plans[index].node
    assert.ok(session.dispatch({ type: 'execute' }))
    for (let i = 0; i < 6000 && f.node; i++) session.tick()
    assert.ok(!f.node)
    const { range, speed } = separation(f, coast(target, f.t - t))
    assert.ok(Math.abs(range - 76) < 0.1)
    assert.ok(speed < 1)
    assert.ok(Math.abs(before - stats(f.stages).dv - plans[index].dv) < 0.01)
  }
})

await test('an unused maneuver remains editable after several laps and an armed burn cancels on switch', () => {
  for (const armed of [false, true]) {
    const a = orbit()
    assert.ok(a.state.f)
    assert.ok(a.dispatch({ type: 'node', value: { axis: 'prograde', amount: armed ? 45 : 0 } }))
    if (armed) assert.ok(a.dispatch({ type: 'execute' }))
    const world = registry(storage())
    world.begin('Explorer')
    assert.ok(world.active)
    const id = world.active.id
    world.park(a)
    const b = orbit()
    world.begin('Observer')
    assert.ok(b.state.f)
    b.state.f.t = 7500
    const other = world.objects(b.state.bodies)[0]
    assert.equal(other.mode, 'coast')
    const expected = other.at(b.state.f.t)
    if (!armed) {
      assert.ok(expected.node)
      const scheduled = expected.node.at
      other.at(b.state.f.t + 90000)
      assert.equal(other.at(b.state.f.t).node?.at, scheduled)
    }
    world.park(b)
    const resumed = world.take(id)
    assert.ok(resumed)
    const { flight } = resumed
    assert.equal(flight.t, expected.t)
    assert.equal(flight.x, expected.x)
    assert.deepEqual(flight.stages, a.state.f.stages)
    if (armed) assert.ok(!flight.node)
    else assert.ok(flight.node && flight.node.at > flight.t)
  }
})

await test('a free lunar intercept crosses spheres in the background and stops before impact', () => {
  const a = orbit()
  const f = a.state.f
  assert.ok(f)
  const selene = f.bodies[6]
  const p = position(selene, f.t)
  Object.assign(f, {
    x: p.x + selene.soi + 1000,
    y: p.y,
    z: 0,
    vx: p.vx - 500,
    vy: p.vy,
    vz: 0,
    orbit: false,
    achieved: true,
  })
  const departure = a.snapshot()
  const world = registry(storage())
  world.begin('Free return')
  assert.ok(world.active)
  const id = world.active.id
  world.park(a)
  const b = orbit()
  world.begin('Observer')
  assert.ok(b.state.f)
  b.state.f.t = 10300
  const warnings: string[] = []
  world.tick(b.state.f, (text) => warnings.push(text))
  assert.ok(warnings.some((text) => text.includes('Impact course')))
  assert.equal(world.find(id)?.mode, 'impact')
  world.park(b)
  const moon = world.take(id)
  assert.ok(moon && departure.flight && world.active)
  assert.equal(moon.flight.body, 6)
  const held = createSession({ checkpoint: moon })
  assert.ok(held.state.f)
  const m = measure(held.state.f)
  assert.ok(m.alt / -m.vr > 110)
  assert.equal(held.state.warp, 1)
  assert.deepEqual(moon.flight.stages, departure.flight.stages)
  assert.ok(world.active.history.some((e) => e.text.includes('Selene')))
  const replay = createSession({ checkpoint: replaySnapshot(departure, world.clock + 15000) })
  assert.ok(replay.state.f)
  assert.equal(replay.state.f.b.id, 2)
  assert.equal(replay.state.f.x, f.x)
  assert.equal(replay.state.f.vx, f.vx)
})

await test('a hosted fleet starts at the confirmed epoch and stays in its own system', () => {
  const db = storage()
  const system = { id: 'a', systemTime: Date.UTC(2026, 0, 1) / 1000 }
  const fleet = registry(db, undefined, system)
  assert.equal(fleet.clock, system.systemTime)
  assert.ok(fleet.syncClock(system.systemTime + 10))
  const flight = createSession({ epoch: fleet.clock })
  flight.state.f = start(flight.state.bodies, 2, design(), false)
  fleet.begin('Test', flight)
  assert.ok(!fleet.syncClock(system.systemTime + 200))
  flight.state.f.t = 27
  fleet.park(flight)
  assert.equal(fleet.clock, system.systemTime + 37)
  assert.equal(registry(db).entries.length, 0)
  assert.equal(registry(db, undefined, { ...system, id: 'b' }).entries.length, 0)
  const restored = registry(db, undefined, { ...system, systemTime: fleet.clock })
  assert.equal(restored.entries.length, 1)
  assert.equal(restored.clock, fleet.clock)
})

await test('offline warp before launch keeps the system clock across reloads', () => {
  const db = storage()
  const fleet = registry(db)
  fleet.advanceClock(86_400 * 5)
  assert.equal(registry(db).clock, 86_400 * 5)
  // Hosted systems take their clock from the server.
  assert.equal(registry(db, undefined, { id: 'hosted', systemTime: 10 }).clock, 10)
})

await test('a tab with an older clock never rewinds the saved offline clock', () => {
  const db = storage()
  const behind = registry(db)
  const ahead = registry(db)
  ahead.advanceClock(5000)
  behind.advanceClock(10)
  behind.saveClock()
  assert.equal(registry(db).clock, 5000)
})

await test('a replay keeps its origin without inheriting standard flight eligibility', () => {
  const db = storage(),
    world = registry(db),
    first = orbit()
  first.state.mode = 'standard'
  world.begin('First', first)
  world.park(first)
  const [source] = world.entries
  const fork = createSession({ checkpoint: replaySnapshot(source.checkpoint, world.clock) })
  world.begin('Branch', fork, source.id)
  world.park(fork)
  const copy = registry(db).entries.find((e) => e.parent)
  assert.deepEqual(copy?.parent, { id: source.id, at: source.checkpoint.flight.t })
  assert.equal(copy?.checkpoint.mode, 'sandbox')
  assert.equal(source.checkpoint.mode, 'standard')
})

function formation(gap: number, speed: number, offset = 0) {
  const db = storage(),
    world = registry(db)
  const parked = orbit()
  assert.ok(parked.state.f)
  world.begin('Relay', parked)
  world.park(parked)
  const target = world.entries[0]
  const pilot = createSession({ checkpoint: parked.snapshot(), traffic: world.traffic })
  const f = pilot.state.f
  assert.ok(f)
  f.x -= gap
  f.vx += speed
  f.z += offset
  pilot.state.mode = 'debug'
  world.begin('Scout', pilot)
  const events: string[] = []
  pilot.subscribe((e) => events.push(e.message ?? e.type))
  return { world, target, pilot, f, db, events }
}
await test('a solo pilot brakes on an intercept, transfers momentum and persists both vessels', () => {
  const { world, target, pilot, f, db, events } = formation(18, 4)
  pilot.state.warp = 50
  pilot.tick()
  assert.equal(pilot.state.warp, 1)
  assert.match(events.join(' '), /Relay · collision course/)
  const before = target.checkpoint
  for (let i = 0; i < 300 && target.checkpoint === before; i++) pilot.tick()
  assert.notEqual(target.checkpoint, before)
  assert.match(events.join(' '), /Relay · contact/)
  const after = target.checkpoint.flight
  assert.ok(after.vx > before.flight.vx + 0.5)
  assert.ok(f.vx < before.flight.vx + 3.5)
  assert.ok(Math.abs(f.vx + after.vx - 2 * before.flight.vx - 4) < 1)
  assert.equal(target.checkpoint.mode, 'debug')
  assert.ok(world.tick(f))
  world.park(pilot)
  const restored = registry(db)
  assert.equal(restored.entries.length, 2)
  assert.equal(restored.find(target.id)?.checkpoint.flight.vx, after.vx)
  assert.equal(restored.find(target.id)?.history[0].checkpoint?.mode, 'debug')
})
await test('a passing solo ship stays at high warp and leaves the parked orbit untouched', () => {
  const { target, pilot, f, events } = formation(18, 4, 120)
  const before = structuredClone(target.checkpoint)
  const time = f.t
  pilot.state.warp = 50
  for (let i = 0; i < 12; i++) pilot.tick()
  assert.equal(pilot.state.warp, 50)
  assert.ok(f.t > time + 9)
  assert.deepEqual(target.checkpoint, before)
  assert.equal(
    events.some((e) => e.includes('contact')),
    false,
  )
})

await test('very fast crossing from rails cannot skip a fleet vessel', () => {
  const { target, pilot, events } = formation(30, 4200)
  const initial = target.checkpoint.flight.vx
  pilot.state.warp = 50
  pilot.tick()
  assert.equal(pilot.state.warp, 1)
  assert.ok(events.some((e) => e.includes('contact at')))
  assert.ok(target.checkpoint.flight.vx > initial + 1000)
})

await test('solo and server resolve the same intercept on the same tick', () => {
  const { target, pilot, f } = formation(18, 4)
  const room = new FlightRoom()
  const parked = room.join(),
    moving = room.join()
  parked.session = createSession({ checkpoint: target.checkpoint, externalClock: true })
  moving.session = createSession({ checkpoint: pilot.snapshot(), externalClock: true })
  const before = target.checkpoint
  let hit = false
  room.onContact = () => {
    hit = true
  }
  for (let i = 0; i < 300 && !hit; i++) {
    pilot.tick()
    room.step()
    assert.equal(hit, target.checkpoint !== before)
  }
  assert.ok(hit && parked.session.state.f && moving.session.state.f)
  for (const axis of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) {
    assert.ok(Math.abs(parked.session.state.f[axis] - target.checkpoint.flight[axis]) < 0.01, axis)
    assert.ok(Math.abs(moving.session.state.f[axis] - f[axis]) < 0.01, axis)
  }
})

await test('a struck coast keeps turning across orbits, out-of-order map samples and boarding', () => {
  const { world, target, pilot, f } = formation(18, 4)
  f.y += 4
  const original = target.checkpoint
  for (let i = 0; i < 300 && target.checkpoint === original; i++) pilot.tick()
  assert.equal(target.mode, 'coast')
  const struck = target.checkpoint.flight
  assert.ok(Math.abs(struck.rate) > 1e-6)
  world.park(pilot)
  const map = world.objects(f.bodies, world.clock).find((o) => o.id === target.id)
  assert.ok(map)
  const elapsed = period(map.at(0)) + 3
  const expected = { ...struck }
  rotateBody(expected, elapsed)
  const later = map.at(elapsed)
  map.at(1)
  assert.equal(map.at(elapsed).pitch, later.pitch)
  assert.ok(Math.abs(later.pitch - expected.pitch) < 1e-8)
  world.advanceClock(elapsed)
  const boarded = world.take(target.id)
  assert.ok(boarded)
  for (const k of ['pitch', 'yaw', 'bank'] as const) assert.equal(boarded.flight[k], later[k])
})

await test('a second coast hits the slowing pilot within the same tick', () => {
  const db = storage()
  const world = registry(db)
  const lead = orbit()
  const f = lead.state.f
  assert.ok(f)
  const spacing = 2 * contactHull(f).radius + 0.005
  const trailing = createSession({ checkpoint: lead.snapshot() })
  const pilot = createSession({ checkpoint: lead.snapshot(), traffic: world.traffic })
  assert.ok(trailing.state.f && pilot.state.f)
  // Both followers start with identical velocities and a small positive gap.
  pilot.state.f.x -= spacing
  trailing.state.f.x -= 2 * spacing
  pilot.state.f.vx += 4
  trailing.state.f.vx += 4
  world.begin('Lead', lead)
  world.park(lead)
  world.begin('Trailing', trailing)
  world.park(trailing)
  const [back, front] = world.entries
  const initial = back.checkpoint.flight.vx
  world.begin('Middle', pilot)
  pilot.tick()
  assert.ok(front.checkpoint.flight.vx > f.vx + 0.5)
  assert.ok(back.checkpoint.flight.vx < initial - 0.1)
  world.park(pilot)
  assert.equal(registry(db).find(back.id)?.checkpoint.flight.vx, back.checkpoint.flight.vx)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { replaySnapshot, registry, vesselMode } from '../src/fleet/registry.ts'
import { measure, start, stats } from '../src/flight/sim.ts'
import { design } from '../src/vehicle/parts.ts'
import { coast } from '../src/flight/maneuvers.ts'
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
  const expected = world.objects(second.state.bodies, 1)[0].at(second.state.f.t)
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
  const [marker] = restored.objects(mission.state.bodies, 1)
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
  const [marker] = world.objects(donor.state.bodies, 1)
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

await test('background flight crosses into Selene orbit with the same capture and clock as foreground flight', () => {
  const db = storage()
  const world = registry(db)
  const a = createSession()
  a.dispatch({ type: 'launch', value: { site: 2, config: design() } })
  for (let i = 0; i < 12000; i++) a.tick()
  assert.ok(a.dispatch({ type: 'transfer', value: 6 }))
  assert.ok(a.state.f)
  for (let i = 0; i < 3000 && a.state.f.transfer?.leg === 'Wait'; i++) a.tick()
  assert.equal(a.state.f.transfer?.leg, 'Cruise')
  world.begin('Moonship')
  assert.ok(world.active)
  const id = world.active.id
  world.park(a)
  const b = createSession({ epoch: world.clock })
  b.dispatch({ type: 'launch', value: { site: 2, config: design() } })
  for (let i = 0; i < 12000; i++) b.tick()
  world.begin('Relay')
  assert.ok(b.state.f)
  const before = world.objects(b.state.bodies, 1)[0]
  assert.equal(before.mode, 'transit')
  for (let i = 0; i < 8000 && a.state.f.transfer; i++) a.tick()
  assert.equal(a.state.f.b.id, 6)
  assert.equal(a.state.f.transfer, null)
  b.state.f.t = a.state.f.t - world.clock + 300
  const alerts: string[] = []
  world.tick(b.state.f, (text) => alerts.push(text))
  assert.ok(alerts.some((text) => text.includes('Arrival')))
  assert.equal(world.objects(b.state.bodies, 1)[0].b.id, 6)
  world.park(b)
  const reloaded = registry(db)
  const moon = reloaded.take(id)
  assert.ok(moon && reloaded.active)
  assert.equal(moon.flight.body, 6)
  assert.equal(moon.flight.t + moon.epoch, reloaded.clock)
  // The flown ship rounds at every tick, the parked one only at each event.
  for (const [i, { fuel }] of a.state.f.stages.entries())
    assert.ok(Math.abs(moon.flight.stages[i].fuel - fuel) < 0.001)
  assert.ok(reloaded.active.history.some((e) => e.text.includes('sphere of influence')))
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
    const other = world.objects(b.state.bodies, 1)[0]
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

await test('an unguided lunar intercept crosses spheres in the background, and a later replay rotates with Selene', () => {
  const a = createSession()
  a.dispatch({ type: 'launch', value: { site: 2, config: design() } })
  for (let i = 0; i < 12000; i++) a.tick()
  assert.ok(a.dispatch({ type: 'transfer', value: 6 }))
  assert.ok(a.state.f)
  for (let i = 0; i < 3000 && a.state.f.transfer?.leg === 'Wait'; i++) a.tick()
  const departure = a.snapshot()
  assert.ok(a.dispatch({ type: 'abort' }))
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
  for (let i = 0; i < 8000 && replay.state.f.transfer; i++) replay.tick()
  assert.equal(replay.state.f.b.id, 6)
  assert.equal(replay.state.f.transfer, null)
  assert.ok(replay.state.f.orbit)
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

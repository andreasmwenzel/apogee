import { isDebrisSave } from '../src/flight/checkpoint.ts'
import { crossing } from './harness/launch/crossing.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { departure, memory } from './harness/debris-fleet.ts'
import { required } from '../src/required.ts'
import { registry, parseVessel } from '../src/fleet/registry.ts'
import { soloDebris } from '../src/fleet/debris.ts'
import { visibleDebris, debrisSource } from '../src/flight/debris-view.ts'
import { createSession } from '../src/flight/session.ts'

await test('retired carrier motors hit on the same tick after a solo reload as a server departure', () => {
  const { db, b, room, step, board } = departure()
  const { pilot, world } = board()
  const f = required(pilot.state.f)
  assert.equal(soloDebris(world.debris, f, true)?.length, 2)
  const id = debrisSource(required(visibleDebris(f))[0])?.id
  assert.ok(id)
  let hit = false,
    contact = false
  room.onContact = () => {
    hit = true
  }
  pilot.subscribe((e) => {
    if (e.type === 'contact') contact = true
  })
  for (let i = 0; i < 120 && !hit; i++) {
    step()
    pilot.tick()
    assert.equal(contact, hit)
  }
  assert.ok(hit)
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const)
    assert.ok(Math.abs(b[key] - f[key]) < 1e-6, key)
  world.store(pilot)
  const restored = registry(db)
  const motor = restored.debris.groups.find((g) => g.source.number === 1)
  assert.ok(motor)
  assert.equal(motor.save.released.length, 2)
  assert.equal(debrisSource(motor.save.released[0])?.id, id)
  assert.ok(motor.save.released.some((p) => p.hit != null))
})
await test('unpiloted time advances detached hardware and never duplicates it when boarding', () => {
  const { db, fleet } = departure()
  const initial = fleet.debris.groups[0].save.released[0]
  const fuel = initial.fuel
  fleet.advanceClock(0.25)
  fleet.saveClock()
  assert.ok(initial.fuel < fuel)
  const saved = required(parseVessel(required(db.getItem('apogee-vessel-v1-' + fleet.entries[0].id))))
  assert.equal(saved.debris?.groups[0].released[0].fuel, initial.fuel)
  const world = registry(db)
  const other = world.debris.groups[0].save.released[0]
  assert.ok(Math.abs(initial.age - other.age) < 1e-9)
  assert.equal(world.debris.groups.length, 1)
  const flight = createSession({ checkpoint: world.entries[0].checkpoint })
  world.begin('New', flight)
  world.park(flight)
  const checkpoint = required(world.take(world.fleet[0].id))
  assert.equal(checkpoint.flight.released, undefined)
  assert.equal(world.debris.groups.length, 1)
})
await test('warp brakes before a previously owned motor reaches the active ship', () => {
  const { board } = departure()
  const { pilot } = board()
  pilot.state.warp = 50
  for (let i = 0; i < 100 && pilot.state.warp > 1; i++) pilot.tick()
  assert.equal(pilot.state.warp, 1)
})

await test('the active carrier can hit a coasting target with a released stage', () => {
  const { room, step } = crossing()
  for (let i = 0; i < 90; i++) step()
  const db = memory()
  const world = registry(db)
  world.advanceClock(room.tick / 60)
  const other = required(room.members.get(2)).session
  world.begin('Target', other)
  world.park(other)
  const entry = world.fleet[0]
  const pilot = createSession({
    checkpoint: required(room.members.get(1)).session.snapshot(),
    traffic: world.traffic,
  })
  world.begin('Carrier', pilot)
  let hit = false
  pilot.subscribe((e) => {
    if (e.type === 'contact') hit = true
  })
  for (let i = 0; i < 120 && !hit; i++) pilot.tick()
  assert.ok(hit)
  assert.ok(entry.savedAt > room.tick / 60)
  assert.ok(pilot.state.f?.released?.some((p) => p.hit != null))
  assert.ok(world.store(pilot))
  assert.equal(registry(db).find(entry.id)?.savedAt, entry.savedAt)
})

await test('dense close traffic lowers warp without changing the ten individual physics steps', () => {
  function scenario(warp: number) {
    const { board } = departure()
    const { world, pilot } = board()
    const f = required(pilot.state.f)
    const pieces = world.debris.groups[0].save.released
    const template = pieces[0]
    pieces.length = 0
    for (let i = 0; i < 129; i++)
      pieces.push({
        ...template,
        serial: i + 1,
        x: f.x,
        y: f.y,
        z: f.z + 20 + i / 100,
        vx: f.vx,
        vy: f.vy,
        vz: f.vz,
        force: 0,
      })
    pilot.state.warp = warp
    return { world, pilot }
  }
  const fast = scenario(100)
  fast.pilot.tick()
  assert.equal(fast.pilot.state.warp, 10)
  const slow = scenario(1)
  for (let i = 0; i < 10; i++) slow.pilot.tick()
  assert.deepEqual(fast.world.debris.groups[0].save.released, slow.world.debris.groups[0].save.released)
})

await test('a debug motor marks only the affected flight and the flag survives reload', () => {
  const { db, board } = departure()
  const { world, pilot } = board()
  const group = world.debris.groups[0].save
  group.debug = true
  pilot.state.mode = 'standard'
  pilot.tick()
  assert.equal(pilot.state.mode, 'standard')
  for (let i = 1; i < 200 && pilot.state.mode === 'standard'; i++) pilot.tick()
  assert.equal(pilot.state.mode, 'debug')
  assert.ok(world.store(pilot))
  assert.equal(registry(db).find(required(world.active).id)?.checkpoint.mode, 'debug')
})

await test('reject ambiguous serials and impossible detached masses', () => {
  const { fleet } = departure()
  const data = required(fleet.entries[0].debris)
  assert.ok(isDebrisSave(data))
  const [a, b] = data.groups[0].released
  const old = b.serial
  b.serial = a.serial
  assert.ok(!isDebrisSave(data))
  b.serial = old
  a.mass = a.fuel
  assert.ok(!isDebrisSave(data))
})

await test('a bounced motor carries debug provenance across a pilot change without marking its sibling', () => {
  const { db, board } = departure()
  const { world, pilot } = board()
  pilot.state.mode = 'debug'
  const group = world.debris.groups[0]
  for (const p of group.save.released) p.impact = 10000
  for (let i = 0; i < 78; i++) pilot.tick()
  const [right, left] = group.save.released
  assert.equal(right.hit, undefined)
  assert.notEqual(right.rate, 0)
  assert.equal(left.rate, 0)
  world.park(pilot)
  const field = registry(db).debris
  const [bounced, other] = required(field.groups.find((g) => g.source.number === group.source.number)).save
    .released
  assert.equal(bounced.serial, right.serial)
  assert.equal(other.serial, left.serial)
  assert.ok(field.debug(bounced))
  assert.ok(!field.debug(other))
})

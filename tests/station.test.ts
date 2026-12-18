import assert from 'node:assert/strict'
import test from 'node:test'
import { FlightRoom } from '../src/cooperative/room.ts'
import { stationRun } from './harness/station/scenario.ts'
import { command } from './harness/launch/mission.ts'
import { entryVehicle } from './harness/station/entry.ts'
import { compile } from '../src/vehicle/assembly.ts'
import { structure } from '../src/flight/structure.ts'
import { massProperties } from '../src/flight/mass.ts'
import { measure } from '../src/flight/sim.ts'
import { required } from '../src/required.ts'

void test('three independent strikes transfer momentum and disperse real hardware', () => {
  const room = new FlightRoom(),
    pilot = room.join(),
    run = stationRun(room, pilot)
  assert.equal(room.active().length, 8)
  const f = required(pilot.session.state.f)
  assert.equal(f.stages[0].rcs?.length, 8)
  assert.equal(f.stages[0].force, 510000)
  command(room, required(room.members.get(2)), 'triggerScenario')
  for (let i = 0; i < 1200; i++) room.step(run)
  assert.equal(room.debris.field(room.active()).size, 192)
  command(room, pilot, 'triggerScenario')
  room.step(run)
  assert.equal(room.debris.field(room.active()).size, 195)
  const groups = room.debris.detached.map((d) => required(d.f.released))
  const incoming = groups.slice(3).map((w) => w[0])
  const wheels = groups.slice(0, 3).map((w, i) => [incoming[i], ...w])
  function momentum() {
    return wheels.map((w) =>
      (['vx', 'vy', 'vz'] as const).map((k) => w.reduce((sum, p) => sum + p.mass * p[k], 0)),
    )
  }
  for (let i = 0; i < 500; i++)
    room.step(() => {
      const before = momentum()
      run()
      momentum().forEach((v, j) => v.forEach((n, k) => assert.ok(Math.abs(n - before[j][k]) < 1e-5)))
    })
  assert.deepEqual(
    incoming.map((p) => Math.round(required(p.hit) * 60)),
    [217, 334, 457],
  )
  for (const w of wheels) assert.ok(w.slice(1).every((p) => p.rate !== 0))
})

void test('a missed tank does not trigger a timed explosion', () => {
  const room = new FlightRoom(),
    pilot = room.join(),
    run = stationRun(room, pilot)
  command(room, pilot, 'triggerScenario')
  room.step(run)
  const [tank] = required(room.debris.detached[3].f.released)
  const [rim] = required(room.debris.detached[0].f.released)
  tank.z += 100
  for (let i = 0; i < 300; i++) room.step(run)
  assert.equal(tank.hit, undefined)
  assert.equal(rim.rate, 0)
})

void test('first browser command changes the crossing', () => {
  function crossing(slide: number) {
    const room = new FlightRoom(),
      pilot = room.join(),
      run = stationRun(room, pilot)
    for (let i = 0; i < 1250; i++) {
      if (i === 200 || i === 800)
        room.input(pilot, {
          seq: i === 200 ? 1 : 2,
          command: { type: 'slide', value: i === 200 ? slide : 0 },
        })
      room.step(run)
    }
    assert.equal(pilot.ack, 2)
    return required(pilot.session.state.f)
  }
  const a = crossing(0),
    b = crossing(1)
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 5)
})

void test('suborbital P8 uses the workshop compiler and normal staging in air', () => {
  const room = new FlightRoom(),
    pilot = room.join(),
    run = stationRun(room, pilot, 'entry')
  const owner = required(room.members.get(8)),
    f = required(owner.session.state.f)
  assert.deepEqual(f.stages, compile(entryVehicle()))
  assert.equal(structure(f).fins.length, 4)
  const mass = massProperties(f).mass
  command(room, owner, 'triggerScenario')
  for (let i = 0; i < 1800; i++) room.step(run)
  assert.ok(measure(f).alt < f.b.H && f.q > 9000)
  assert.equal(f.released?.length ?? 0, 0)
  assert.equal(f.stages.length, 13)
  command(room, pilot, 'triggerScenario')
  room.step(run)
  assert.equal(f.stages.length, 12)
  assert.ok(massProperties(f).mass < mass)
  for (let i = 0; i < 150; i++) room.step(run)
  assert.equal(f.capsule, true)
  assert.equal(room.debris.field(room.active()).size, 16)
  assert.ok(required(f.released).every((p) => (p.temperature ?? 0) > 285))
  assert.equal(room.scenario?.remaining, 0)
})

void test('a pilot can hit a mounted spoke or steer through the same station intact', () => {
  for (const dodge of [false, true]) {
    const room = new FlightRoom()
    const pilot = room.join()
    const run = stationRun(room, pilot, 'crash')
    const field = () => room.debris.field(room.active())
    assert.equal(field().size, 512)
    const contacts: number[][] = []
    room.onContact = (a, b) => contacts.push([a, b])
    while (room.tick < 1500) {
      const i = room.tick
      if (dodge && i === 310) command(room, pilot, 'rate', 10)
      if (dodge && (i === 120 || i === 300)) command(room, pilot, 'heave', i === 120 ? 1 : 0)
      room.step(run)
      if (!dodge && room.scenario?.remaining === 448 && room.debris.detached.length === 1) {
        assert.deepEqual(contacts[0], [8, 1])
        assert.ok(room.debris.detached[0].f.released?.some((p) => p.hit != null))
      }
    }
    assert.equal(room.scenario?.remaining, dodge ? 512 : 0)
    assert.equal([...field().values()].filter((p) => p.mount).length, dodge ? 512 : 0)
    if (dodge) {
      assert.deepEqual(contacts, [])
      assert.equal(room.rate, 10)
    } else assert.ok(contacts.some(([owner, target]) => owner < 0 && target === 1))
  }
})

void test('10× clears formation, brakes before a mounted spoke and checks the released cloud', () => {
  const room = new FlightRoom()
  const pilot = room.join()
  const run = stationRun(room, pilot, 'crash')
  command(room, pilot, 'rate', 10)
  room.step(run)
  assert.equal(room.tick, 10)
  while (room.rate === 10 && room.tick < 1000) room.step(run)
  assert.equal(room.rate, 1)
  assert.match(room.reason, /P1 · station on collision course/)
  const warning = room.tick
  while (room.scenario?.remaining === 512 && room.tick < 1100) room.step(run)
  assert.ok(Math.abs(room.tick - warning - 300) <= 1)
  while (room.tick < 1200) room.step(run)
  command(room, pilot, 'rate', 50)
  room.step(run)
  assert.equal(room.rate, 1)
  assert.match(room.reason, /P8 · thrust/)
  while (room.tick < 1260) room.step(run)
  command(room, pilot, 'rate', 10)
  room.step(run)
  assert.equal(room.rate, 1)
  assert.match(room.reason, /debris on collision course/)
})

void test('the default flyby clears all eight rings hands-off at 50×', () => {
  const room = new FlightRoom()
  const pilot = room.join()
  const run = stationRun(room, pilot, 'flyby')
  command(room, pilot, 'rate', 20)
  room.step(run)
  assert.equal(room.tick, 20)
  command(room, pilot, 'rate', 50)
  for (let i = 0; i < 60; i++) room.step(run)
  assert.equal(room.tick, 3020)
  assert.equal(room.scenario?.remaining, 512)
  assert.equal(room.rate, 50)
})

void test('observer orbits are circular and the command ship clears the ejecting spine', () => {
  const room = new FlightRoom()
  const pilot = room.join()
  const run = stationRun(room, pilot, 'flyby')
  const altitudes = room
    .active()
    .slice(1, 7)
    .map(({ f }) => {
      const m = measure(f)
      assert.ok(Math.abs(m.vr) < 1e-8)
      assert.ok(Math.abs(Math.hypot(f.vx, f.vy, f.vz) - m.circular) < 1e-8)
      return Math.round(m.alt - 200000)
    })
  assert.deepEqual(
    altitudes.sort((a, b) => a - b),
    [-620, -470, -320, 320, 470, 620],
  )
  const hits: number[] = []
  room.onContact = (a, b) => hits.push(a, b)
  command(room, pilot, 'triggerScenario')
  for (let i = 0; i < 600; i++) room.step(run)
  assert.equal(room.scenario?.remaining, 0)
  assert.deepEqual(hits, [])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, type Clock } from '../server/timeline.ts'
import { parseCheckpoint } from '../src/flight/checkpoint.ts'
import { range } from '../src/flight/docking.ts'
import { coast, period } from '../src/flight/maneuvers.ts'
import { fixedPosition } from '../src/flight/rotation.ts'
import { createSession, type Session } from '../src/flight/session.ts'
import { defaults, measure, start, stats, step, type Flight } from '../src/flight/sim.ts'
import { newWalk } from '../src/flight/eva.ts'
import { required } from '../src/required.ts'

const now = 1_790_000_000.25
const rates = [1, 5, 25, 100, 1000, 100_000, 1_000_000]
const flight = (s: Session) => required(s.state.f)

function send(s: Session, type: string, value?: unknown) {
  assert.ok(s.dispatch({ type, value }), type + ' rejected at ' + s.state.f?.phase)
}
function launch(epoch = now, auto = true, site = 2) {
  const s = createSession({ epoch, rotation: true, scale: 1, offset: 0 })
  send(s, 'launch', { site, config: defaults, auto })
  while (!s.state.f) s.tick()
  return s
}
function restore(s: Session) {
  return createSession({ checkpoint: required(parseCheckpoint(JSON.parse(JSON.stringify(s.snapshot())))) })
}
function synced(clock: Clock, sessions: Session[]) {
  for (const s of sessions) assert.equal(s.state.epoch + flight(s).t, clock.time)
}
// Returns the number of host ticks. Every call is checked for a common time.
function until(clock: Clock, sessions: Session[], done: () => unknown, max = 5000) {
  let ticks = 0
  while (!done()) {
    assert.ok(++ticks < max, 'timeout ' + sessions.map((s) => s.state.f?.phase).join(', '))
    const { time } = clock
    advance(clock, sessions)
    assert.ok(clock.time > time)
    for (const s of sessions) assert.ok(!flight(s).end, flight(s).end)
    synced(clock, sessions)
  }
  return ticks
}
// A ship on any trajectory, with its engine off and controls released.
function adrift(epoch: number, body: number, state: Partial<Flight>) {
  const s = launch(epoch, false)
  const f = flight(s)
  Object.assign(f, { b: f.bodies[body], throttle: 0, vx: 0, vy: 0, vz: 0, x: 0, y: 0, z: 0, ...state })
  return s
}
function close(a: number, b: number, error: number, label = '') {
  assert.ok(Math.abs(a - b) <= error, `${label} ${a} differs from ${b}`)
}
function near(a: Pick<Flight, 'x' | 'y' | 'z'>, b: Pick<Flight, 'x' | 'y' | 'z'>, error: number) {
  close(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), 0, error, 'position')
}
// One ship in orbit at the shared time, for tests that start there.
const parked = (() => {
  const clock = { time: now, rate: 25 },
    s = launch()
  until(clock, [s], () => flight(s).orbit && !flight(s).auto)
  return { time: clock.time, s }
})()
const orbiting = () => ({ clock: { time: parked.time, rate: 1_000_000 }, s: restore(parked.s) })

await test('an empty or finished world runs at the requested rate', () => {
  const s = launch()
  flight(s).end = 'Impact'
  const before = s.snapshot()
  for (const rate of rates) {
    const clock = { time: now, rate }
    advance(clock, [])
    close(clock.time - now, rate / 60, 1e-6)
    advance(clock, [s])
    close(clock.time - now, rate / 30, 1e-6)
    assert.equal(clock.rate, rate)
  }
  assert.deepEqual(s.snapshot(), before)
})

await test('powered flight holds the whole world to 25× and matches a local ascent', () => {
  const s = launch(),
    local = launch(),
    other = orbiting().s
  const pad = launch()
  Object.assign(flight(pad), { landed: true, throttle: 0 })
  // Bring the orbiting ship to the same date by giving it the launch epoch.
  other.state.epoch = now - flight(other).t
  const clock = { time: now, rate: 1_000_000 }
  for (let i = 0; i < 240; i++) {
    const { time } = clock
    advance(clock, [other, s, pad])
    close(clock.time - time, 25 / 60, 1e-6)
    synced(clock, [other, s, pad])
  }
  assert.equal(clock.rate, 1_000_000)
  for (let i = 0; i < 6000; i++) local.tick()
  close(measure(flight(s)).alt, measure(flight(local)).alt, 0.1)
  close(stats(flight(s).stages).dv, stats(flight(local).stages).dv, 0.1)

  for (const rate of [1, 5, 25]) {
    const own = { time: now, rate },
      ship = launch()
    advance(own, [ship])
    close(own.time - now, rate / 60, 1e-6)
    synced(own, [ship])
  }
})

await test('an unattended ascent reaches orbit, then the calendar runs free', () => {
  const { clock, s } = orbiting()
  const f = flight(s)
  const before = measure(f),
    fuel = stats(f.stages).mass
  const end = clock.time + 365.25 * 86400
  const ticks = until(clock, [s], () => clock.time >= end)
  assert.ok(ticks <= 1900, 'ticks ' + ticks)
  const after = measure(f)
  close(after.ap, before.ap, 0.01)
  close(after.pe, before.pe, 0.01)
  assert.equal(stats(f.stages).mass, fuel)
  assert.ok(f.orbit && f.temperature > 150 && f.temperature < 450)
})

await test('coasts follow the conic for closed and open orbits', () => {
  const { clock, s } = orbiting()
  const f = flight(s)
  clock.rate = 100_000
  const initial = { ...f },
    expected = coast(f, 100_000 / 60)
  advance(clock, [s])
  near(f, expected, 0.01)
  assert.ok(clock.time - parked.time > period(initial) * 0.5)

  // A hyperbolic flyby of Ares, compared with the flight integrator.
  const b = f.bodies[3]
  const speed = Math.sqrt((2 * b.mu) / (b.R * 8)) * 1.4
  const flyby = () => adrift(now, 3, { y: b.R * 8, vy: -speed * 0.9, vx: speed * 0.44 })
  const exact = flyby(),
    reference = flight(flyby())
  const open = { time: now, rate: 100_000 }
  assert.equal(measure(reference).ap, Infinity)
  let low = Infinity
  until(open, [exact], () => {
    low = Math.min(low, measure(flight(exact)).r)
    return measure(flight(exact)).vr > 0
  })
  while (flight(exact).t - reference.t > 1e-7) step(reference, Math.min(0.05, flight(exact).t - reference.t))
  near(flight(exact), reference, 25)
  assert.equal(flight(exact).b.id, 3)
  assert.ok(low < b.R * 8)
})

await test('a ship leaving the Sun does not hold back the calendar', () => {
  const sun = launch().state.bodies[0]
  const r = 3e10,
    v = Math.sqrt((2 * sun.mu) / r) * 1.2
  const s = adrift(now, 0, { y: r, vy: v })
  const clock = { time: now, rate: 1_000_000 }
  const start = clock.time
  for (let i = 0; i < 600; i++) advance(clock, [s])
  synced(clock, [s])
  close(clock.time - start, 1e7, 1)
  assert.ok(measure(flight(s)).r > r * 2)
})

await test('docked and landed ships stay attached through long skips', () => {
  const { clock, s } = orbiting()
  const f = flight(s)
  send(s, 'dock')
  clock.rate = 1000
  until(clock, [s], () => f.docked)
  close(range(f), 14, 0.08)
  const ground = launch(clock.time, false, 6)
  const g = flight(ground)
  Object.assign(g, { landed: true, throttle: 0 })
  const site = fixedPosition(g)
  clock.rate = 1_000_000
  const begin = clock.time
  for (let i = 0; i < 2000; i++) advance(clock, [s, ground])
  synced(clock, [s, ground])
  close(clock.time - begin, 2000 * (1e6 / 60), 0.01)
  close(range(f), 14, 0.08)
  near(fixedPosition(g), site, 0.1)
})

await test('an armed burn fires at its mission time whatever the rate', () => {
  const results = [25, 1000, 1_000_000].map((rate) => {
    const { clock, s } = orbiting()
    const f = flight(s)
    const burns: number[] = []
    s.subscribe((e) => {
      if (e.type === 'burn') burns.push(e.time)
    })
    send(s, 'node', { axis: 'prograde', amount: 60 })
    send(s, 'node', { axis: 'eta', amount: 700 })
    const at = required(f.node).at
    send(s, 'execute')
    clock.rate = rate
    until(clock, [s], () => !f.node)
    close(required(burns[0]), at, 1e-6)
    clock.rate = 1
    while (f.t < at + 60) advance(clock, [s])
    return { m: measure(f), dv: stats(f.stages).dv }
  })
  for (const r of results.slice(1)) {
    close(r.m.ap, results[0].m.ap, 1)
    close(r.m.pe, results[0].m.pe, 1)
    close(r.dv, results[0].dv, 1e-6)
  }
})

await test('a draft burn moves on to the next lap', () => {
  const { clock, s } = orbiting()
  const f = flight(s)
  send(s, 'node', { axis: 'prograde', amount: 60 })
  const { at } = required(f.node),
    lap = period(f)
  for (let i = 0; i < 50; i++) advance(clock, [s])
  const laps = (required(f.node).at - at) / lap
  close(laps, Math.round(laps), 1e-3)
  assert.ok(required(f.node).at > f.t && required(f.node).at <= f.t + lap * 1.001)
})

await test('a moon transfer and an interplanetary route finish beside a parked ship', () => {
  const { clock, s: moon } = orbiting()
  const planet = restore(parked.s),
    idle = restore(parked.s)
  const fleet = [moon, idle, planet]
  send(moon, 'transfer', 6)
  send(planet, 'route', 4)
  const ticks = until(clock, fleet, () => !flight(moon).transfer && !flight(planet).transfer)
  assert.ok(ticks < 3600, 'ticks ' + ticks)
  for (const [s, body] of [
    [moon, 6],
    [planet, 4],
  ] as const) {
    assert.equal(flight(s).b.id, body)
    assert.ok(flight(s).orbit && measure(flight(s)).e < 0.01)
  }
  // The moon lander can use the rest of its automatic guidance.
  send(moon, 'land')
  until(clock, fleet, () => flight(moon).landed)
  assert.ok(required(flight(moon).touchdown).speed < 3)
  assert.equal(flight(idle).b.id, 2)
})

await test('a lunar return reaches the Terra entry corridor', () => {
  const { clock, s } = orbiting()
  const f = flight(s)
  send(s, 'transfer', 6)
  until(clock, [s], () => !f.transfer)
  send(s, 'return')
  until(clock, [s], () => !f.guidance)
  assert.equal(f.b.id, 2)
  const m = measure(f)
  assert.ok(m.vr < 0 && m.alt > f.b.H && m.pe > 0 && m.pe < f.b.H)
})

await test('large skips cannot pass through an atmosphere, moon or sphere of influence', () => {
  const moon = launch().state.bodies[6]
  // Aim a fast vertical shot at Selene's future position.
  const r = 1.5e6,
    v = 4500
  const probe = { ...start(launch().state.bodies, 2, defaults, false), throttle: 0, y: r, vy: v, vx: 0 }
  while (measure(probe).r < moon.D) step(probe, 0.5)
  const angle = moon.phase + moon.rate * probe.t
  const aimed = {
    x: Math.sin(angle) * r,
    y: Math.cos(angle) * r,
    vx: Math.sin(angle) * v,
    vy: Math.cos(angle) * v,
  }
  const s = adrift(now, 2, aimed)
  const clock = { time: now, rate: 1_000_000 }
  until(clock, [s], () => flight(s).b.id === 6)
  for (let i = 0; i < 2000 && !flight(s).end; i++) advance(clock, [s])
  assert.equal(flight(s).end, 'Impact')

  // A suborbital drop enters the air at no more than 25×.
  const b = s.state.bodies[2]
  const falling = adrift(now, 2, { y: b.R + 200_000, vx: 500 })
  const drop = { time: now, rate: 1_000_000 }
  until(drop, [falling], () => flight(falling).q > 0)
  const entry = measure(flight(falling)).alt
  assert.ok(entry > b.H * 0.97 && entry < b.H, 'entry ' + entry)
  const { time } = drop
  advance(drop, [falling])
  close(drop.time - time, 25 / 60, 1e-6)
})

await test('fleet order, checkpoints and other ships do not change a flight', () => {
  const build = () => {
    const { clock, s } = orbiting()
    send(s, 'transfer', 7)
    const eccentric = adrift(clock.time, 2, { y: 9e5, vx: 3600 })
    return { clock, ships: [s, eccentric, launch(clock.time)] }
  }
  const a = build(),
    b = build()
  for (let i = 0; i < 900; i++) {
    advance(a.clock, a.ships)
    advance(b.clock, [...b.ships].reverse())
    if (i === 300 || i === 700) b.ships = b.ships.map(restore)
  }
  assert.equal(a.clock.time, b.clock.time)
  a.ships.forEach((s, i) => assert.deepEqual(s.snapshot(), b.ships[i].snapshot()))
})

await test('a dry stack, a local pause or a held key cannot strand a ship in time', () => {
  const { clock, s } = orbiting()
  const f = flight(s)
  for (const stage of f.stages) stage.fuel = 0
  f.throttle = 1
  for (let i = 0; i < 10; i++) advance(clock, [s])
  assert.ok(clock.time - parked.time > 9 * (1e6 / 60))
  f.throttle = 0
  send(s, 'steer', 1)
  send(s, 'pause', true)
  s.state.steer = 1
  const { time } = clock
  advance(clock, [s])
  close(clock.time - time, 25 / 60, 1e-6)
  synced(clock, [s])
  assert.ok(!s.state.pause && s.state.warp === clock.rate)
})

await test('an astronaut walks in real time while the world skips ahead', () => {
  const s = launch()
  const f = flight(s)
  Object.assign(f, { landed: true, eva: true, throttle: 0, walk: newWalk() })
  const walk = required(f.walk)
  walk.x = 60
  s.state.steer = 1
  const clock = { time: now, rate: 100_000 }
  for (let i = 0; i < 60; i++) advance(clock, [s])
  synced(clock, [s])
  close(clock.time - now, 100_000, 1e-3)
  close(walk.x, 65.1, 0.01)
})

await test('integration work stays bounded for a busy world', () => {
  const ships = Array.from({ length: 200 }, () => launch())
  let calls = 0
  const counted = ships.map((s) => ({
    ...s,
    tick(limit?: number) {
      calls++
      s.tick(limit)
    },
  }))
  const clock = { time: now, rate: 1_000_000 }
  advance(clock, counted)
  synced(clock, ships)
  // 200 simultaneous launches share 1,000 physics steps.
  close(clock.time - now, 5 / 60, 1e-6)
  assert.ok(calls <= 400)
})

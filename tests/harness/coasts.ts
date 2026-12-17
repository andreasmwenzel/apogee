// Fly the same trips at the controls and parked, then compare where they end up.
// Also checks that frame timing cannot change a parked flight, and reports how
// long a fleet takes to advance at each warp. Timings are for comparison only.
import assert from 'node:assert/strict'
import { registry } from '../../src/fleet/registry.ts'
import { createSession, type Session } from '../../src/flight/session.ts'
import { start, type Flight } from '../../src/flight/sim.ts'
import { design } from '../../src/vehicle/parts.ts'
import { required } from '../../src/required.ts'

function memory() {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}
const flight = (s: Session) => required(s.state.f)

// Full tanks in a low orbit. The fixture skips the climb, not the physics.
export function orbiting(altitude = 120000, stretch = 1, tilt = 0) {
  const s = createSession({ rotation: true })
  const f = (s.state.f = start(s.state.bodies, 2, design(), false))
  f.y = f.b.R + altitude
  const v = Math.sqrt((f.b.mu / f.y) * stretch)
  Object.assign(f, { vx: v * Math.cos(tilt), vy: 0, vz: v * Math.sin(tilt), throttle: 0 })
  Object.assign(f, { orbit: true, achieved: true, align: true, pitch: Math.PI / 2 })
  s.state.warp = 1000
  return s
}
function guided(target: number) {
  const s = orbiting()
  const type = s.state.bodies[target].parent === 2 ? 'transfer' : 'route'
  for (const stage of flight(s).stages) stage.isp *= 4 // Reach every planet with one test craft.
  if (!s.dispatch({ type, value: target })) return
  return s
}
// Reach a given elapsed time in frames of a given size, with the ship parked.
function park(s: Session, frames: (t: number) => number, end: number) {
  const world = registry(memory())
  world.begin('Parked', s)
  const id = required(world.active).id
  world.park(s)
  const observer = orbiting()
  world.begin('Observer', observer)
  const clock = flight(observer)
  const t0 = clock.t
  const messages: string[] = []
  for (let t = 0; t < end;) {
    t = Math.min(end, t + frames(t))
    clock.t = t0 + t
    world.tick(clock, (text) => messages.push(text))
  }
  world.park(observer)
  return { flight: required(world.take(id)).flight, entry: required(world.find(id)), messages }
}
const apart = (a: Pick<Flight, 'x' | 'y' | 'z'>, b: Pick<Flight, 'x' | 'y' | 'z'>) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const fuel = (f: { stages: { fuel: number }[] }) => f.stages.reduce((n, s) => n + s.fuel, 0)

console.log('Guided trips, at the controls and parked')
for (const target of [6, 7, 8, 1, 3, 4, 5]) {
  const fly = guided(target)
  if (!fly) {
    console.log('  no route to', target)
    continue
  }
  const name = fly.state.bodies[target].name
  const left = createSession({ checkpoint: fly.snapshot() })
  left.state.pause = false
  const t0 = flight(fly).t
  let ticks = 0
  while (flight(fly).transfer && ticks++ < 2e6) fly.tick()
  const f = flight(fly)
  assert.equal(f.b.id, target, name + ' · ' + f.event + (f.end ?? ''))
  const end = f.t - t0 + 5000
  while (flight(fly).t - t0 < end - 1e-7) {
    fly.state.warp = 1000
    fly.tick(end - (flight(fly).t - t0))
  }
  const slow = park(createSession({ checkpoint: left.snapshot() }), () => 83.3, end)
  const jump = park(createSession({ checkpoint: left.snapshot() }), () => end, end)
  assert.deepEqual(
    [slow.flight.x, slow.flight.y, slow.flight.vx, slow.flight.vy, fuel(slow.flight)],
    [jump.flight.x, jump.flight.y, jump.flight.vx, jump.flight.vy, fuel(jump.flight)],
  )
  assert.equal(jump.flight.body, target)
  console.log(
    ' ',
    name.padEnd(8),
    `${(end / 86400).toFixed(1)} days`.padEnd(12),
    `position ${apart(f, jump.flight).toExponential(1)} m`,
    `fuel ${Math.abs(fuel(f) - fuel(jump.flight)).toExponential(1)} kg`,
    `| skin ${f.temperature.toFixed(0)} vs ${jump.flight.temperature.toFixed(0)} K`,
    `battery ${(f.wheelCharge ?? 1).toFixed(2)} vs ${(jump.flight.wheelCharge ?? 1).toFixed(2)}`,
    `pitch ${f.pitch.toFixed(2)} vs ${jump.flight.pitch.toFixed(2)}`,
  )
}

console.log('Unguided moon crossings, parked in 1/60 s, 83 s and single-jump frames')
let crossed = 0
for (let i = 0; i < 60; i++) {
  const make = () => {
    const s = orbiting(200000, 1.8 + (i % 12) * 0.012, i % 3 ? 0 : 0.2)
    flight(s).t = i * 977
    return s
  }
  const end = 150000
  const runs = [() => 83.3, () => 7.7, () => end].map((frames) => park(make(), frames, end))
  for (const run of runs) assert.deepEqual(run.flight, runs[0].flight)
  if (runs[0].entry.history.some((e) => e.text.startsWith('Entered'))) crossed++
}
console.log(`  60 flights, ${crossed} met another body, every frame pattern identical`)

console.log('Milliseconds to advance a fleet by one 60 Hz frame: median, worst')
for (const count of [10, 100, 1000])
  for (const warp of [1, 5000, 1000000]) {
    const world = registry(memory())
    for (let i = 0; i < count; i++) {
      const s = i % 2 ? orbiting(200000, 1.8 + (i % 12) * 0.012, 0.2) : required(guided(6))
      if (i % 2) flight(s).t = i * 97
      world.begin('Ship ' + i, s)
      world.park(s)
    }
    const observer = orbiting()
    world.begin('Observer', observer)
    const times: number[] = []
    for (let i = 0; i < 200; i++) {
      flight(observer).t += warp / 60
      const t = performance.now()
      world.tick(flight(observer))
      times.push(performance.now() - t)
    }
    const first = times.shift() ?? 0
    times.sort((a, b) => a - b)
    console.log(
      `  ${String(count).padStart(4)} ships at ${String(warp).padStart(7)}x`,
      times[times.length >> 1].toFixed(3),
      times.at(-1)?.toFixed(2),
      '| first frame',
      first.toFixed(1),
    )
  }

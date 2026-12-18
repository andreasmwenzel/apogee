import { compose, spine } from '../src/vehicle/assembly.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pilot, track, visualFlight } from '../src/cooperative/model.ts'
import { rotate } from '../src/flight/rotation.ts'
import { Wake, capacity } from '../src/render/trails.ts'
import { required } from '../src/required.ts'

await test('exhaust stays in the rotating atmosphere and fades after cutoff', () => {
  const wake = new Wake(),
    { f } = pilot(1)
  const source = { x: 0, y: f.b.R + 1000, z: 0 }
  Object.assign(f, source, { thrust: 1 })
  wake.sample(f)
  f.t = 0.4
  Object.assign(f, rotate(f.b, source, f.t))
  wake.sample(f)
  assert.equal(wake.points.length, 2)
  assert.ok(Math.abs(required(wake.points.at(-1)).x) < 1e-6)
  f.thrust = 0
  f.t = 1
  wake.sample(f)
  assert.equal(wake.points.length, 2)
  f.t = 26
  wake.sample(f)
  assert.equal(wake.points.length, 0)
})

await test('wake is bounded and never bridges stale tracks, vacuum or a new launch', () => {
  const wake = new Wake(),
    { f } = pilot(2)
  Object.assign(f, { x: 0, y: f.b.R + 1000, thrust: 1 })
  for (let i = 0; i < 600; i++) {
    f.t = i / 60
    f.y += 10
    wake.sample(f)
  }
  assert.equal(wake.points.length, capacity)
  wake.sample(f, true)
  f.t += 0.2
  f.y += 100
  wake.sample(f)
  assert.ok(required(wake.points.at(-2)).t <= f.t - 0.2 + 1e-6)
  f.t = 0
  f.y = f.b.R + f.b.H + 10
  wake.sample(f)
  assert.equal(wake.points.length, 0)
})

await test('tracks include actual power and deployed hardware independently of phase', () => {
  const p = pilot(1)
  Object.assign(p.f, { thrust: 123, throttle: 0.42, gear: true })
  assert.equal(track(p).power, 0.42)
  assert.equal(track(p).gear, true)
  p.f.thrust = 0
  assert.equal(track(p).power, undefined)
})

await test('a peer reduced to a bare pod has no propulsion stack to compile', () => {
  const p = pilot(1)
  const hull = compose(p.f.config, spine(p.f.config).slice(0, 1))
  const f = visualFlight(p.f.bodies, { design: hull, capsule: true }, track(p))
  assert.ok(f.capsule)
  assert.equal(f.stages.length, 0)
})

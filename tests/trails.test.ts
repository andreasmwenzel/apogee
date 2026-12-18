import { measure } from '../src/flight/sim.ts'
import { compose, spine } from '../src/vehicle/assembly.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pilot } from './harness/launch/mission.ts'
import { track, visualFlight } from '../src/cooperative/model.ts'
import { rotate } from '../src/flight/rotation.ts'
import { Wake, capacity, trailHistory } from '../src/render/trails.ts'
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

await test('the wake develops beyond the flame at both local and remote sample rates', () => {
  function climb(hz: number) {
    const { f } = pilot(1)
    const history = trailHistory()
    const sizes: number[] = []
    for (let i = 0; i <= hz; i++) {
      const t = i / hz
      Object.assign(f, rotate(f.b, { x: 0, y: f.b.R + 1000 + t * 120, z: 0 }, t), {
        t,
        thrust: 1,
        throttle: 1,
      })
      sizes.length = 0
      history({ view: 'pad', f }, measure(f), 10, (_x, y, _z, size, alpha) => {
        assert.ok(y + size / 2 < -5)
        assert.ok(alpha > 0 && alpha <= 1)
        sizes.push(size)
      })
      if (t <= 0.25) assert.equal(sizes.length, 0)
    }
    assert.ok(sizes.length > 10)
    return sizes
  }
  const remote = climb(10),
    local = climb(60)
  assert.equal(remote.length, local.length)
  for (const [i, size] of local.entries()) assert.ok(Math.abs(size - remote[i]) < 0.1)
})

await test('a hovering engine vents beyond the flame in the local surface frame', () => {
  const { f } = pilot(1),
    history = trailHistory()
  const sample = (t: number, turn: number) => {
    Object.assign(f, rotate(f.b, { x: 0, y: f.b.R + 700, z: 0 }, t), { t, pitch: Math.PI / 4, thrust: 1 })
    const points: number[][] = []
    history({ view: 'pad', f }, measure(f), 10, (x, y, z) => points.push([x, y, z]), turn)
    return points
  }
  sample(0, 0)
  assert.equal(sample(0.5, 0).length, 0)
  const [x, y, z] = required(sample(2, 0)[0])
  assert.ok(y < -10)
  const [a, b, c] = required(sample(2, Math.PI / 2)[0])
  assert.ok(Math.abs(a - z) + Math.abs(b - y) + Math.abs(c + x) < 1e-6)
})

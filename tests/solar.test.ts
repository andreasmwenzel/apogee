import test from 'node:test'
import assert from 'node:assert/strict'
import { system, measure, start, step, defaults, tau } from '../src/flight/sim.ts'
import {
  epochs,
  positions,
  sunlight,
  launchSite,
  localVector,
  coordinates,
  obscuration,
  spinPeriod,
} from '../src/world/ephemeris.ts'
import { wind } from '../src/flight/rotation.ts'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
const close = (a: number, b: number, tolerance = 1e-8) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
await test('axial tilt and the direction of spin agree with pad velocity and fixed longitude', () => {
  for (const b of system(1, true).slice(1)) {
    const t = spinPeriod(b) * 0.31
    const p = launchSite(b, t)
    const v = wind({ ...p, b })
    const a = launchSite(b, t - 0.05),
      c = launchSite(b, t + 0.05)
    for (const k of ['x', 'y', 'z'] as const) close((c[k] - a[k]) / 0.1, v[k], 1e-5)
    const geo = coordinates(b, t, p)
    close(geo.longitude, 0)
    close(geo.latitude, b.tilt)
    close(coordinates(b, t + spinPeriod(b) / 4, p).longitude, -tau / 4)
  }
})
await test('eclipse includes totality and penumbra, without darkening the sunward side', () => {
  const bodies = system(1, true),
    b = bodies[2],
    t = 130
  const p = positions(bodies, t)[2],
    r = b.R + 80000
  const v = { x: (r * p.x) / b.D, y: (r * p.y) / b.D, z: 0 }
  const behind = sunlight(bodies, b, t, v)
  close(behind.visibility, 0)
  assert.equal(behind.occluder, b)
  const front = sunlight(bodies, b, t, { x: -v.x, y: -v.y, z: 0 })
  close(front.visibility, 1)
  const edge = Math.asin(b.R / r) + Math.asin(b.R / b.D)
  const fraction = sunlight(bodies, b, t, {
    x: v.x * Math.cos(edge) - v.y * Math.sin(edge),
    y: v.x * Math.sin(edge) + v.y * Math.cos(edge),
    z: 0,
  }).visibility
  close(fraction, 0.5, 0.01)
  close(obscuration(1, 0.5, 0), 0.25)
})
await test('lighting presets are orbital initial conditions and survive a checkpoint', () => {
  for (const [name, offset] of Object.entries(epochs)) {
    const a = createSession({ rotation: true, offset })
    const checkpoint: unknown = JSON.parse(JSON.stringify(a.snapshot()))
    assert.ok(isCheckpoint(checkpoint))
    const b = createSession({ checkpoint })
    const bodies = b.state.bodies,
      terra = bodies[2]
    const ship = start(bodies, 2, defaults)
    const local = localVector(sunlight(bodies, terra, 0, ship), measure(ship))
    close(local.y, -Math.cos(5.3 + offset), 0.001)
    if (name === 'dawn') assert.ok(local.x > 0 && local.y > 0)
    if (name === 'night') assert.ok(local.y < 0)
  }
})

await test('unpowered elliptical coast closes after 10 periods within a centimetre', () => {
  const bodies = system(1, true),
    f = start(bodies, 2, defaults, false)
  const r = f.b.R + 85000,
    a = r * 1.24
  Object.assign(f, { y: r, vx: Math.sqrt(f.b.mu * (2 / r - 1 / a)), throttle: 0, orbit: true })
  const period = tau * Math.sqrt(a ** 3 / f.b.mu)
  const steps = Math.ceil(period / 0.5)
  for (let i = 0; i < 10 * steps; i++) step(f, period / steps)
  const miss = Math.hypot(f.x, f.y - r, f.z)
  assert.ok(miss < 0.01, 'Miss distance ' + miss + ' m')
})

import { forecast } from '../src/world/forecast.ts'
import { geographicMatrix, inertialBasis } from '../src/render/planet-light.ts'
import { Vector3 } from 'three'
import { shadowCaster } from '../src/world/ephemeris.ts'

await test('flight nadir, map longitude and geographic coordinates identify the same terrain', () => {
  const f = start(system('full', true), 2, defaults)
  Object.assign(f, { x: 4000000, y: 3500000, z: -4200000, t: 83044 })
  const m = measure(f),
    frame = geographicMatrix(f.b, f.t)
  const nadir = new Vector3(0, 1, 0).applyMatrix3(inertialBasis(m)).applyMatrix3(frame)
  const map = new Vector3().copy(f).normalize().applyMatrix3(frame)
  close(nadir.distanceTo(map), 0)
  const geo = coordinates(f.b, f.t, f)
  close(geo.latitude, -Math.asin(nadir.z))
  close(geo.longitude, Math.atan2(nadir.x, nadir.y))
})
await test('forecast predicts the actual eclipse and exit on both scales, including cooling in shadow', () => {
  for (const scale of [1, 'full'] as const) {
    const bodies = system(scale, true, epochs.noon),
      f = start(bodies, 2, defaults, false)
    const r = f.b.R + (scale === 1 ? 85000 : 400000)
    Object.assign(f, { y: r, vx: Math.sqrt(f.b.mu / r), throttle: 0, orbit: true })
    const prediction = forecast(f)
    assert.ok(prediction)
    const { pieces, duration } = prediction
    assert.deepEqual(
      pieces.map((p) => p.day),
      [true, false, true],
    )
    close(pieces[pieces.length - 1].to, duration)
    for (const p of pieces.slice(0, 2)) {
      const temp = f.temperature
      while (f.t < p.to - 0.5) step(f, Math.min(0.5, p.to - 0.5 - f.t))
      assert.equal(sunlight(bodies, f.b, f.t, f).visibility > 0.5, p.day)
      step(f, 0.5)
      step(f, 0.5)
      assert.equal(sunlight(bodies, f.b, f.t, f).visibility > 0.5, !p.day)
      assert.ok(p.day ? f.temperature > temp : f.temperature < temp)
    }
  }
})
await test('a transiting moon shades a local patch while the rest of Terra remains illuminated', () => {
  const bodies = system(1, true, epochs.noon),
    b = bodies[2]
  bodies[6].phase = 0
  const pts = positions(bodies, 0)
  const caster = shadowCaster(bodies, b, pts, sunlight(bodies, b, 0))
  assert.ok(caster)
  close(caster.r, bodies[6].R / b.R)
  close(sunlight(bodies, b, 0, launchSite(b, 0)).visibility, 0)
  close(sunlight(bodies, b, 0, { x: 0.8 * b.R, y: 0.6 * b.R, z: 0 }).visibility, 1)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { required } from '../src/required.ts'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { registry, replaySnapshot } from '../src/fleet/registry.ts'
import { defaults, measure, start, system, type Flight } from '../src/flight/sim.ts'
import { fixedPosition, relative, rotateLanded } from '../src/flight/rotation.ts'
import { groundPoint, localScale } from '../src/world/ground.ts'
import { elevation, localElevation, terrainAt, hasTerrain } from '../src/world/surface.ts'
import { launchSite, spinPeriod } from '../src/world/ephemeris.ts'
import { padHeight, terraGround, terraSites, afloat, seaLevel, valleyHeight } from '../src/world/terra.ts'
import { portOffset } from '../src/world/spaceport.ts'
import { inertialBasis, surfaceBasis } from '../src/render/planet-light.ts'

function close(a: number, b: number, tolerance = 1e-5) {
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
}

function approach(id: number, lon: number, lat: number, epoch = 11743) {
  const s = createSession({ epoch })
  const f = (s.state.f = start(s.state.bodies, id, defaults, false))
  const r = f.b.R + elevation(f.b, lon, lat) + 0.02
  f.t = 835
  f.throttle = 0
  f.x = r * Math.sin(lon) * Math.cos(lat)
  f.y = r * Math.cos(lon) * Math.cos(lat)
  f.z = r * Math.sin(lat)
  rotateLanded(f, epoch + f.t)
  const m = measure(f)
  f.vx -= 2 * m.ux
  f.vy -= 2 * m.uy
  f.vz -= 2 * m.uz
  close(m.alt - terrainAt(f.b, m, f.t), 0.02)
  s.tick()
  assert.ok(f.landed, f.b.name)
  close(relative(f).v, 0)
  return s
}
function checkSite(f: Flight, lon: number, lat: number) {
  const m = measure(f)
  const p = groundPoint(f)
  close(p.lon, lon, 1e-8)
  close(p.lat, lat, 1e-8)
  close(m.alt, terrainAt(f.b, m, f.t))
  close(m.alt * localScale, localElevation(f.b, lon, lat, 0, 0))
  const basis = inertialBasis(m)
  surfaceBasis(basis, f.b, f.t, p.lon, 0)
  const east = new Vector3(1, 0, 0).applyMatrix3(basis)
  const fixed = fixedPosition({ b: f.b, t: f.t, x: east.x, y: east.y, z: east.z })
  close(fixed.x, Math.cos(lon))
  close(fixed.y, -Math.sin(lon))
  close(fixed.z, 0)
}

await test('manual touchdowns on every solid world stay on the same terrain across rotation and reload', () => {
  for (const b of system()) {
    if (!hasTerrain(b)) {
      assert.ok([0, 4].includes(b.id))
      continue
    }
    const lon = -1,
      lat = b.id === 2 ? 0 : 0.47
    const s = approach(b.id, lon, lat)
    const f = required(s.state.f)
    checkSite(f, lon, lat)
    assert.ok(s.dispatch({ type: 'eva' }))
    s.dispatch({ type: 'steer', value: 1 })
    for (let i = 0; i < 60; i++) s.tick()
    const saved: unknown = JSON.parse(JSON.stringify(s.snapshot()))
    assert.ok(isCheckpoint(saved))
    const restored = required(createSession({ checkpoint: saved }).state.f)
    assert.deepEqual(restored.walk, f.walk)
    const elapsed = spinPeriod(b) * 1.37
    restored.t += elapsed
    rotateLanded(restored, elapsed)
    checkSite(restored, lon, lat)
    const replay = createSession({ checkpoint: replaySnapshot(saved, saved.epoch + f.t + elapsed) })
    checkSite(required(replay.state.f), lon, lat)
  }
})

await test('Meridian stays put on approach, EVA and relaunch. Inland slopes and water stop descent at different heights', () => {
  const radius = system()[2].R * localScale
  const s = approach(2, 40 / radius, 30 / radius)
  const f = required(s.state.f)
  const pad = required(portOffset(f))
  close(pad.x, -40)
  close(pad.z, -30)
  close(measure(f).alt * localScale + padHeight, valleyHeight(40, 30))
  assert.ok(s.dispatch({ type: 'eva' }))
  for (const [i, site] of terraSites(f).entries()) {
    const original = terraSites(null)[i]
    close(site.x - pad.x, original.x)
    close(site.z - pad.z, original.z)
  }
  assert.ok(s.dispatch({ type: 'eva' }))
  assert.ok(s.dispatch({ type: 'relaunch', value: false }))
  s.tick()
  assert.ok(!f.landed && !f.end)
  close(groundPoint(f).x, 40)
  const hill = required(approach(2, 250 / radius, 130 / radius).state.f)
  assert.ok(measure(hill).alt > 20)
  close(measure(hill).alt * localScale + padHeight, terraGround(250, 130))
  for (const [lon, lat] of [
    [0, -200 / radius],
    [0.6, 0],
  ]) {
    const ocean = approach(2, lon, lat)
    const pod = required(ocean.state.f)
    close(measure(pod).alt * localScale + padHeight, seaLevel)
    assert.ok(afloat(pod))
    assert.equal(ocean.dispatch({ type: 'eva' }), false)
  }
})

await test('parked surface traffic and a newly launched observer agree on the rotating ground', () => {
  const epoch = 18000
  const world = registry(undefined, undefined, { id: 'rotating', systemTime: epoch })
  const s = approach(2, -1, 0, epoch)
  world.begin('Parked')
  const id = required(world.active).id
  world.park(s)
  world.syncClock(world.clock + 8000)
  const observer = createSession({ epoch: world.clock })
  const marker = world.objects(observer.state.bodies)[0]
  for (const t of [90, 0, 24000, 10]) checkSite(marker.at(t), -1, 0)
  const boarded = createSession({ checkpoint: required(world.take(id)) })
  checkSite(required(boarded.state.f), -1, 0)
})

await test('a new epoch preserves the launch meridian and the parent-facing side of each moon', () => {
  const epoch = 1767225600 + 8307
  const first = createSession({ epoch })
  for (const b of first.state.bodies.slice(1)) {
    const dt = spinPeriod(b) * 0.36
    const next = createSession({ epoch: epoch + dt }).state.bodies[b.id]
    const pad = launchSite(b, dt)
    const actual = launchSite(next, 0)
    close(new Vector3().copy(pad).distanceTo(actual), 0)
    if (!b.parent) continue
    const parentAngle = (body: typeof b) =>
      fixedPosition({ b: body, t: 0, x: -Math.sin(body.phase), y: -Math.cos(body.phase), z: 0 })
    close(new Vector3().copy(parentAngle(b)).distanceTo(parentAngle(next)), 0)
  }
})

await test('a landed ship keeps its heading through contact, rotation and manual relaunch', () => {
  // Terra spins upright, so use a tilted moon where inertial east turns against the ground.
  const s = approach(3, -1, 0.47)
  const f = required(s.state.f)
  const turn = () => surfaceBasis(inertialBasis(measure(f)), f.b, f.t, groundPoint(f).lon, 0)
  const heading = turn()
  assert.ok(Math.abs(heading) > 0.01)
  close(f.yaw, heading)
  const dt = spinPeriod(f.b) / 4
  f.t += dt
  rotateLanded(f, dt)
  close(f.yaw, heading)
  assert.ok(Math.abs(turn() - heading) > 0.01)
  assert.ok(s.dispatch({ type: 'relaunch', value: false }))
  close(f.yaw + turn(), heading)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createTraffic, mapTarget, mapObjects, selectedObject, type MapState } from '../src/map/sandbox.ts'
import { defaults, start, system, measure } from '../src/flight/sim.ts'
import { station } from '../src/flight/docking.ts'
import { positions } from '../src/world/ephemeris.ts'
import { mapCamera } from '../src/map/camera.ts'

const close = (a: number, b: number, epsilon = 1e-4) =>
  assert.ok(Math.abs(a - b) < epsilon, a + ' differs from ' + b)
await test('traffic stays bound to its parent and closes over one period on every scale', () => {
  for (const scale of [0.65, 1, 1.25, 'full'] as const) {
    const bodies = system(scale, true)
    const traffic = createTraffic(bodies)
    assert.equal(new Set(traffic.map((o) => o.id)).size, traffic.length)
    for (const o of traffic) {
      const f = o.at(1234)
      const m = measure(f)
      assert.ok(m.pe > o.b.H && m.ap + o.b.R < (o.b.soi ?? Infinity), o.name)
      const later = o.at(1234 + o.duration)
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) close(later[k], f[k], 0.001)
      if (o.id === 'meridian') {
        const actual = station({ b: o.b }, 1234)
        for (const k of ['x', 'y', 'vx', 'vy'] as const) close(actual[k], f[k])
      }
    }
  }
})
await test('custom sandbox definitions specify an inclined ellipse and reject unusable orbits', () => {
  const bodies = system()
  const example = {
    id: 'test',
    kind: 'probe' as const,
    name: 'Test probe',
    parent: 'Selene',
    pe: 1.25,
    ap: 2.2,
    node: 15,
    tilt: 68,
  }
  const o = createTraffic(bodies, [example]).at(-1)
  assert.ok(o)
  close(measure(o.at(0)).r, 1.25 * o.b.R)
  close(measure(o.at(o.duration / 2)).r, 2.2 * o.b.R)
  close(measure(o.at(0)).inclination, (68 * Math.PI) / 180)
  for (const change of [
    { id: 'active' },
    { id: 'meridian' },
    { parent: 'Unknown' },
    { pe: 0.9 },
    { ap: 1.22 },
    { ap: 500 },
    { tilt: NaN },
  ])
    assert.throws(() => createTraffic(bodies, [{ ...example, ...change }]))
})
await test('world, traffic and active ship locks keep all three coordinates at the viewport pivot', () => {
  const bodies = system(1, true),
    traffic = createTraffic(bodies)
  const f = start(bodies, 2, defaults)
  const s = { bodies, traffic, f, selected: 2 }
  const map = mapCamera()
  map.size(1280, 800)
  map.focus(s, 0, 'system', true)
  for (const key of [2, 6, 'survey', 'osprey', 'active', 0]) {
    const obj = traffic.find((o) => o.id === key)
    const id = typeof key === 'number' ? key : (obj?.b.id ?? 2)
    map.focus(s, id, typeof key === 'number' ? 'surface' : 'object', false, key)
    for (let j = 0; j < 20; j++) map.update(s, 0.1)
    for (let i = 0; i < 9; i++) {
      f.t += 1823
      f.z += 325
      map.rotate(39, 54)
      map.zoom(0.86, 404, 130)
      map.update(s, 0.2)
      const local = obj?.at(f.t) ?? (key === 'active' ? f : { x: 0, y: 0, z: 0 })
      const p = positions(bodies, f.t)[id]
      const projected = map.project(p.x + local.x, p.y + local.y, local.z)
      close(projected.x, 799)
      close(projected.y, 400)
      assert.equal(map.following, key)
    }
  }
  map.pan(35, 45)
  assert.equal(map.following, null)
})

await test('selection matches camera priority and resamples live pilots while paused', () => {
  const bodies = system()
  const traffic = createTraffic(bodies)
  const f = start(bodies, 2, defaults)
  const track = traffic[0]
  let time = 0
  const peer = { ...track, kind: 'pilot' as const, name: 'Pilot', at: () => track.at(++time) }
  const s: MapState = {
    bodies,
    selected: 2,
    f,
    traffic,
    fleet: { peers: [peer] },
    owned: [{ ...track, name: 'Saved', owned: true, mode: 'coast', number: 1, at: () => f }],
  }
  assert.equal(selectedObject(s, 0), undefined)
  s.objectId = 'active'
  assert.equal(selectedObject(s, 0)?.state, f)
  s.objectId = track.id
  assert.equal(mapTarget(s, track.id)?.name, 'Saved')
  assert.equal(time, 0)
  assert.deepEqual(
    selectedObject(s, 0),
    mapObjects(s, 0).find((o) => o.id === track.id),
  )
  s.owned = []
  const first = selectedObject(s, 0)
  assert.equal(first?.name, 'Pilot')
  assert.notEqual(selectedObject(s, 0)?.state.x, first?.state.x)
  s.fleet = undefined
  assert.deepEqual(
    selectedObject(s, 42),
    mapObjects(s, 42).find((o) => o.id === track.id),
  )
  s.traffic = []
  assert.equal(selectedObject(s, 42), undefined)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import type { AtlasFlight } from '../src/worlds/types.ts'
import { atlasCamera, projector } from '../src/atlas/camera.ts'
import { clockOffset, distance, duration, stamp } from '../src/atlas/format.ts'
import {
  advance,
  bodies,
  density,
  homeFrame,
  line,
  locate,
  matches,
  prepare,
  separation,
  trace,
} from '../src/atlas/model.ts'
import { positions } from '../src/world/ephemeris.ts'

const launch = Date.UTC(2031, 7, 14, 15) / 1000
const R = bodies[2].R
function flight(fields: Partial<AtlasFlight> = {}): AtlasFlight {
  return {
    id: 'a',
    name: 'Lark',
    world: 'Jo',
    launch,
    real: launch - 86400 * 3,
    status: 'landed',
    target: null,
    samples: [
      [0, 2, 0, R, 0],
      [60, 2, 4000, R + 9000, 0],
      [300, 2, 60000, R, 0],
    ],
    ...fields,
  }
}
const track = (fields?: Partial<AtlasFlight>) => prepare([flight(fields)])[0]
const close = (a: number, b: number, tolerance = 1e-3) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

await test('body separations agree with the simulation at the same calendar date', () => {
  const at = positions(bodies, launch)
  for (const [a, b] of [
    [6, 2],
    [6, 7],
    [11, 2],
    [0, 3],
  ]) {
    const d = separation(a, b, launch)
    close(d.x, at[a].x - at[b].x)
    close(d.y, at[a].y - at[b].y)
  }
})

await test('ships start at ignition, pass through samples and stay at their last position', () => {
  const a = track()
  assert.equal(locate(a, launch - 1), null)
  assert.deepEqual(locate(a, launch), { body: 2, x: 0, y: R, z: 0, gap: false })
  const middle = locate(a, launch + 60)
  close(middle?.x ?? 0, 4000)
  close(middle?.y ?? 0, R + 9000)
  assert.equal(locate(a, launch + 1e9)?.x, 60000)
})

await test('interpolation goes around the planet and flags missing orbits', () => {
  const r = R + 100000
  const samples: AtlasFlight['samples'] = [
    [0, 2, 0, r, 0],
    [600, 2, r, 0, 0],
  ]
  const place = locate(track({ samples }), launch + 300)
  close(Math.hypot(place?.x ?? 0, place?.y ?? 0), r)
  assert.equal(place?.gap, false)
  const sparse = track({ samples: [samples[0], [864000, 2, r, 0, 0]] })
  assert.equal(locate(sparse, launch + 300)?.gap, true)
  assert.ok(trace(sparse, 2).lines.includes(line.gap))
})

await test('a path stays continuous when the ship enters a moon’s gravity', () => {
  const t = 5000,
    d = separation(6, 2, launch + t)
  const a = track({
    target: 6,
    samples: [
      [0, 2, 0, R, 0],
      // The same point, first relative to Terra and then to Selene.
      [t, 2, d.x, d.y - 400000, 0],
      [t, 6, 0, -400000, 0],
      [t + 100, 6, 0, -300000, 0],
    ],
  })
  assert.equal(homeFrame(a), 2)
  assert.deepEqual(a.arrivals, [{ t: launch + t, body: 6 }])
  for (const focus of [0, 2, 6]) {
    const before = locate(a, launch + t - 1e-3),
      after = locate(a, launch + t)
    assert.ok(before && after)
    const p = separation(before.body, focus, launch + t),
      q = separation(after.body, focus, launch + t)
    close(before.x + p.x, after.x + q.x, 10)
    close(before.y + p.y, after.y + q.y, 10)
  }
  const { points } = trace(a, 2)
  const last = separation(6, 2, launch + t + 100)
  close(points.at(-3) ?? 0, last.x)
  close(points.at(-2) ?? 0, last.y - 300000)
})

await test('filters by destination, world and whether the flight got there', () => {
  const all = prepare([
    flight({ id: 'short', target: 6 }),
    flight({ id: 'hop' }),
    flight({ id: 'moon', target: 6, world: 'Kit', samples: [...flight().samples, [900, 6, 0, 150000, 0]] }),
    flight({ id: 'lost', status: 'lost', target: 6 }),
    flight({ id: 'coast', status: 'orbit', target: 3 }),
  ])
  const base = { outcome: 'all', destination: '', world: '', query: '' } as const
  const ids = (filter: Partial<Parameters<typeof matches>[1]>) =>
    all
      .filter((a) => matches(a, { ...base, ...filter }))
      .map((a) => a.flight.id)
      .sort()
  assert.deepEqual(ids({ outcome: 'success' }), ['hop', 'moon'])
  assert.deepEqual(ids({ outcome: 'active' }), ['coast'])
  assert.deepEqual(ids({ outcome: 'ended' }), ['short'])
  assert.deepEqual(ids({ destination: '6' }), ['lost', 'moon', 'short'])
  assert.deepEqual(ids({ destination: 'open' }), ['hop'])
  assert.deepEqual(ids({ query: 'kit' }), ['moon'])
})

await test('incomplete records do not break the calendar', () => {
  const all = prepare([
    flight({ samples: [] }),
    flight({ launch: NaN }),
    flight({
      samples: [
        [0, 99, 0, 0, 0],
        [5, 2, 0, R, 0],
        [4, 2, 0, R, 0],
        [6, 2, NaN, R, 0],
      ],
    }),
  ])
  assert.equal(all.length, 2)
  assert.equal(locate(all[0], launch + 1), null)
  assert.equal(all[1].samples.length, 1)
  for (const a of all) assert.ok(Number.isFinite(trace(a, 2).radius))
})

await test('playback skips quiet years without missing the next launch', () => {
  const year = 31536000
  const all = prepare([flight(), flight({ id: 'b', launch: launch + year })])
  const to = launch + year + 300
  const options = { speed: 'auto', skip: true, to } as const
  assert.equal(advance(all, launch + 300, 0.016, options), launch + year)
  assert.equal(advance(all, launch, 2, { speed: 60, skip: true, to }), launch + 120)
  let t = launch,
    seconds = 0
  while (t < to && seconds < 120) {
    const next = advance(all, t, 1 / 60, options)
    assert.ok(next > t)
    t = next
    seconds += 1 / 60
  }
  assert.equal(t, to)
  assert.ok(seconds > 20 && seconds < 60, seconds + ' seconds')
  assert.deepEqual(density(all, launch, to, 4), [1, 0, 0, 1])
})

await test('zoom holds the point under the cursor and changing frames holds the view', () => {
  const camera = atlasCamera(2, 2e6)
  camera.turn(0.4, 0.7)
  const w = 800,
    h = 600
  const before = camera.view
  const target = { x: 300000, y: 200000, z: 0 }
  const p = projector(before, w, h)(target.x, target.y, target.z)
  // Place the target on the plane through the view center.
  camera.scale(1, 0, 0, 300)
  camera.pan(p.x - w / 2, p.y - h / 2, 300)
  camera.pan(w / 2 - p.x, h / 2 - p.y, 300)
  const again = projector(camera.view, w, h)(target.x, target.y, target.z)
  close(again.x, p.x, 1e-6)
  camera.scale(0.25, p.x - w / 2, p.y - h / 2, 300)
  const zoomed = projector(camera.view, w, h)(target.x, target.y, target.z)
  close(zoomed.x, p.x, 1e-6)
  close(zoomed.y, p.y, 1e-6)

  const d = separation(2, 0, launch)
  camera.refocus(0, launch)
  const moved = projector(camera.view, w, h)(target.x + d.x, target.y + d.y, 0)
  close(moved.x, p.x, 1e-3)
  close(moved.y, p.y, 1e-3)
})

await test('camera trips and followed ships settle on their target', () => {
  const camera = atlasCamera()
  camera.go(2, { x: 0, y: R, z: 0 }, 50000, launch)
  for (let i = 0; i < 120; i++) camera.update(1 / 60)
  assert.deepEqual([camera.view.focus, camera.view.y, camera.view.span], [2, R, 50000])
  for (let i = 0; i < 300; i++) camera.follow(6, { x: 0, y: 200000, z: 0 }, 90000, launch + i, 1 / 60)
  assert.equal(camera.view.focus, 6)
  close(camera.view.y, 200000, 100)
  close(camera.view.span, 90000, 1)
})

await test('times and distances stay readable from a hop to an interplanetary flight', () => {
  assert.equal(duration(0.2), '0 s')
  assert.equal(duration(300), '5 m')
  assert.equal(duration(86400 * 200 + 7200), '200 d 2 h')
  assert.equal(distance(850), '850 m')
  assert.equal(distance(7.32e9), '7.3 million km')
  assert.equal(stamp(launch), '14 Aug 2031, 15:00 UTC')
  assert.equal(stamp(Infinity), 'Unknown')
  assert.equal(clockOffset(launch, launch - 86400 * 3), '3 d ahead of real time')
})

await test('two endings share one departure, even if the branch has earlier samples', () => {
  const original = flight()
  const resumed = flight({ id: 'b', source: 'a', fork: launch + 60, world: 'Branch' })
  const copy = flight({ id: 'c', source: 'a', fork: launch + 300 })
  const tracks = prepare([original, resumed, copy])
  assert.equal(tracks.length, 2)
  assert.deepEqual(
    tracks.map((t) => t.start),
    [launch, launch + 60],
  )
  assert.equal(locate(tracks[1], launch + 10), null)
  assert.equal(prepare([resumed])[0].start, launch)
})

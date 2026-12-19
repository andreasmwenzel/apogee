import test from 'node:test'
import assert from 'node:assert/strict'
import { EntryForecasts } from '../src/flight/entry-forecast.ts'
import { advanceGroup } from '../src/flight/separation.ts'
import { railTarget } from '../src/flight/debris-rails.ts'
import { required } from '../src/required.ts'
import { fixture } from './harness/launch/debris-field.ts'

function drop() {
  const { ships, inject } = fixture()
  inject(1)
  const f = ships[0],
    p = required(f.released)[0]
  Object.assign(p, { x: 0, y: f.b.R + 47000, z: 0, vx: 5200, vy: -750 })
  return { f, p, forecasts: new EntryForecasts() }
}
await test('a fast entry burns up within one tick of the live trajectory, with bounded work', () => {
  const { f, p, forecasts } = drop()
  const q = { ...p },
    live = { ...f, released: [q] }
  let work = 0
  for (let i = 0; i < 1600; i++) {
    forecasts.begin(1)
    advanceGroup(f, 1 / 60, i / 60, { forecasts })
    advanceGroup(live, 1 / 60, i / 60)
    work += forecasts.computed
    if (p.hit && q.hit) break
    assert.ok(Math.abs((p.temperature ?? 285) - (q.temperature ?? 285)) < 1)
  }
  assert.ok(Math.abs(required(p.hit) - required(q.hit)) <= 1 / 60 + 1e-8)
  assert.ok(work > 0 && work < 200)
})
await test('a crossing wakes a fragment before an impulse, then the next forecast uses the new velocity', () => {
  const { f, p, forecasts } = drop()
  forecasts.begin()
  advanceGroup(f, 1 / 60, 0, { forecasts })
  assert.equal(forecasts.sampled, 1)
  const q = { ...p }
  const live = { ...f, released: [q] }
  const observer = { ...railTarget(f), x: p.x, y: p.y, z: 120, vz: -14000 }
  forecasts.begin()
  advanceGroup(f, 1 / 60, 1 / 60, { forecasts, observers: [observer] })
  advanceGroup(live, 1 / 60, 1 / 60)
  assert.equal(forecasts.sampled, 0)
  assert.deepEqual(p, q)
  p.vx = 1000
  forecasts.begin()
  advanceGroup(f, 1 / 60, 2 / 60, { forecasts })
  assert.equal(forecasts.computed, 1)
  for (let i = 3; i < 1600; i++) {
    forecasts.begin()
    advanceGroup(f, 1 / 60, i / 60, { forecasts })
  }
  assert.equal(p.hit, undefined)
})
await test('a distant motor consumes fuel through the forecast and cuts off on the live tick', () => {
  const { f, p, forecasts } = drop()
  Object.assign(p, { y: f.b.R + 200000, force: 40000, fuel: 35, isp: 280, rate: 0.02 })
  const q = { ...p },
    live = { ...f, released: [q] }
  let sampled = 0
  for (let i = 0; i < 170; i++) {
    forecasts.begin()
    advanceGroup(f, 1 / 60, i / 60, { forecasts })
    advanceGroup(live, 1 / 60, i / 60)
    sampled += forecasts.sampled
    assert.equal(p.force, q.force)
    assert.ok(Math.abs(p.mass - q.mass) < 1e-7)
  }
  assert.ok(sampled > 0)
  assert.equal(p.force, 0)
  assert.equal(p.temperature, undefined)
})

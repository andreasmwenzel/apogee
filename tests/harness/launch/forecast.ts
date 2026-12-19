import { bareHullCapacity, bareHullLimit, directHeat, emission } from '../../../src/flight/thermal.ts'
import { internalHeat } from '../../../src/flight/loads.ts'
import { fixture } from './debris-field.ts'
import { EntryForecasts } from '../../../src/flight/entry-forecast.ts'
import { advanceGroup } from '../../../src/flight/separation.ts'
import { railTarget } from '../../../src/flight/debris-rails.ts'
import { required } from '../../../src/required.ts'


// Constant exposure forecast for an isolated skin. Integrate C dT/dt =
// incoming - k T^4 exactly. A changing orbit needs fresh flux samples.
function exposure(
  temperature: number,
  incoming: number,
  limit = bareHullLimit,
  capacity = bareHullCapacity,
  cooling = 1,
) {
  const equilibrium = (incoming / (cooling * emission)) ** 0.25
  const integral = (x: number) => (Math.atanh(x) + Math.atan(x)) / 2
  const seconds =
    temperature >= limit
      ? 0
      : equilibrium <= limit
        ? Infinity
        : ((capacity * equilibrium) / incoming) *
          (integral(limit / equilibrium) - integral(temperature / equilibrium))
  return { equilibrium, seconds }
}

for (const limit of [0, 16, 64, 128, 1024]) {
  const { ships, inject } = fixture()
  inject(1024)
  const forecasts = new EntryForecasts()
  const observers = ships.map(railTarget)
  for (const f of ships)
    for (const p of required(f.released)) Object.assign(p, { y: f.b.R + 42000, vy: -250, vx: 2800 })
  let sampled = 0,
    computed = 0
  const times: number[] = []
  for (let i = -90; i < 300; i++) {
    forecasts.begin(limit)
    const start = performance.now()
    for (const f of ships) advanceGroup(f, 1 / 60, i / 60, { forecasts, observers })
    if (i < 0) continue
    times.push(performance.now() - start)
    sampled += forecasts.sampled
    computed += forecasts.computed
  }
  times.sort((a, b) => a - b)
  console.log({
    limit,
    sampled: sampled / 300,
    computed: computed / 300,
    mean: times.reduce((a, b) => a + b) / 300,
    p99: times[296],
  })
}
for (const vx of [2300, 3600, 5200]) {
  const { ships, inject } = fixture()
  inject(1)
  const f = ships[0],
    p = required(f.released)[0]
  Object.assign(p, { x: 0, y: f.b.R + 47000, z: 0, vx, vy: -750 })
  const q = { ...p },
    other = { ...f, released: [q] }
  const forecasts = new EntryForecasts()
  let distance = 0,
    kelvin = 0,
    segments = 0
  for (let i = 0; i < 7200; i++) {
    forecasts.begin()
    advanceGroup(f, 1 / 60, i / 60)
    advanceGroup(other, 1 / 60, i / 60, { forecasts })
    segments += forecasts.computed
    distance = Math.max(distance, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z))
    kelvin = Math.max(kelvin, Math.abs((p.temperature ?? 285) - (q.temperature ?? 285)))
    if (p.hit && q.hit) break
  }
  console.log({ vx, segments, reference: p.hit, forecast: q.hit, distance, kelvin })
}

for (const km of [4350000, 2200000, 500000, 350000, 300000, 200000, 100000]) {
  const incoming = directHeat((4350000 / km) ** 2)
  console.log({ km, incoming, debris: exposure(285, incoming), ship: exposure(285, incoming + internalHeat) })
}

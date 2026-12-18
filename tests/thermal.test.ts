import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loads } from '../src/flight/loads.ts'
import { absorbedRadiation, emission } from '../src/flight/thermal.ts'
import { start, system, defaults } from '../src/flight/sim.ts'
import { epochs, terraFlux } from '../src/world/ephemeris.ts'
import { required } from '../src/required.ts'

function orbit(side = 1, height = 80000) {
  const f = start(system(epochs.noon), 2, defaults, false)
  f.y = side * (f.b.R + height)
  return f
}

await test('full phase adds reflected sunlight, eclipse leaves planetary infrared and no panel power', () => {
  const day = orbit(),
    night = orbit(-1)
  const sunlit = absorbedRadiation(day)
  const shadow = absorbedRadiation(night)
  const view = (1 - Math.sqrt(1 - (night.b.R / night.y) ** 2)) / 2
  assert.equal(night.irradiance, 0)
  assert.ok(Math.abs(shadow - (view * 0.82 * 0.7 * terraFlux) / 4) < 1e-9)
  const reflected = sunlit - shadow - (0.69 * required(day.irradiance)) / 4
  assert.ok(reflected > 0 && reflected < 0.69 * view * 0.3 * terraFlux)
  const distant = orbit(1, 1200000)
  const distantDay = absorbedRadiation(distant)
  const distantNight = absorbedRadiation(orbit(-1, 1200000))
  assert.ok(distantNight < shadow)
  assert.ok(distantDay - distantNight - (0.69 * required(distant.irradiance)) / 4 < reflected)
})

await test('planet light vanishes around Sol and the direct beam follows inverse square distance', () => {
  const f = start(system(), 0, defaults, false)
  // Keep the orbit off the ecliptic to avoid transiting planets.
  f.x = f.y = 0
  f.z = f.bodies[2].D
  const light = absorbedRadiation(f)
  assert.equal(light, (0.69 * terraFlux) / 4)
  f.t += 1
  f.z *= 2
  assert.equal(absorbedRadiation(f), light / 4)
})

await test('radiators lower the equilibrium temperature without changing absorbed sunlight', () => {
  const bare = orbit(),
    cooled = orbit()
  bare.stages[0].radiators = 0
  cooled.stages[0].radiators = 2
  bare.temperature = cooled.temperature = 900
  const light = loads(bare, 0, 0, 120000)
  assert.equal(loads(cooled, 0, 0, 120000), light)
  assert.ok(cooled.temperature < bare.temperature)
  assert.ok(Math.abs(emission * bare.temperature ** 4 - (light + 72)) < 1e-4)
  assert.ok(Math.abs(1.4 * emission * cooled.temperature ** 4 - (light + 72)) < 1e-4)
})

await test('long coasts track small steps in both sunlight and shadow without overshooting', () => {
  for (const side of [1, -1]) {
    for (const temperature of [100, 900]) {
      const f = orbit(side)
      f.temperature = temperature
      const fine = structuredClone(f)
      const incident = loads(f, 0, 0, 120)
      for (let i = 0; i < 1200; i++) loads(fine, 0, 0, 0.1)
      assert.ok(Math.abs(f.temperature - fine.temperature) < 0.02)
      const equilibrium = ((incident + 72) / emission) ** 0.25
      assert.ok(
        f.temperature > Math.min(temperature, equilibrium) &&
          f.temperature < Math.max(temperature, equilibrium),
      )
    }
  }
})

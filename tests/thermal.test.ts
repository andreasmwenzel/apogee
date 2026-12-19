import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loads } from '../src/flight/loads.ts'
import { absorbedRadiation } from '../src/flight/thermal.ts'
import { start, system, defaults } from '../src/flight/sim.ts'
import { epochs } from '../src/world/ephemeris.ts'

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
  assert.equal(night.irradiance, 0)
  assert.ok(shadow > 0 && sunlit > shadow)
  const distantDay = absorbedRadiation(orbit(1, 1200000))
  const distantNight = absorbedRadiation(orbit(-1, 1200000))
  assert.ok(distantNight < shadow)
  assert.ok(distantDay - distantNight < sunlit - shadow)
})

await test('the direct beam around Sol weakens with distance', () => {
  const f = start(system(), 0, defaults, false)
  // Keep the orbit off the ecliptic to avoid transiting planets.
  f.x = f.y = 0
  f.z = f.bodies[2].D
  const light = absorbedRadiation(f)
  assert.ok(light > 0)
  f.t += 1
  f.z *= 2
  assert.ok(absorbedRadiation(f) < light)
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
})

await test('long coasts track small steps in both sunlight and shadow', () => {
  for (const side of [1, -1]) {
    for (const temperature of [100, 900]) {
      const f = orbit(side)
      f.temperature = temperature
      const fine = structuredClone(f)
      loads(f, 0, 0, 120)
      for (let i = 0; i < 1200; i++) loads(fine, 0, 0, 0.1)
      assert.ok(Math.abs(f.temperature - fine.temperature) < 0.02)
    }
  }
})

import { loads } from '../src/flight/loads.ts'
import { emission, hullCapacity } from '../src/flight/thermal.ts'
import { advanceStructure, heatFin, structure } from '../src/flight/structure.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measure, start, system, type Flight } from '../src/flight/sim.ts'
import { railsStep } from '../src/flight/warp.ts'
import { required } from '../src/required.ts'
import { design } from '../src/vehicle/parts.ts'
import { epochs } from '../src/world/ephemeris.ts'

function advance(f: Flight, target: number, interval: number) {
  while (f.t < target) {
    const dt = railsStep(f, Math.min(interval, target - f.t), () => assert.fail('Left the circular coast'))
    assert.ok(dt > 0)
    assert.ok(!f.end, f.end)
  }
}

await test('minute-long rails requests track hull and fin cooling through a Terra eclipse', () => {
  const fine = start(system(epochs.noon), 2, design({ boost: 0 }))
  Object.assign(fine, { throttle: 0, x: 0, y: fine.b.R + 2e6, z: 0, vy: 0, vz: 0, orbit: true })
  fine.vx = measure(fine).circular
  const period = (2 * Math.PI * fine.y) / fine.vx
  const fast = structuredClone(fine)
  const ids = Object.keys(required(fine.finState))
  assert.equal(ids.length, 2)
  let shadow = false
  const crossings = []
  let peakHullError = 0,
    peakFinError = 0
  for (let t = 60; t <= period; t += 60) {
    advance(fine, t, 1)
    advance(fast, t, 60)
    const dark = required(fine.irradiance) === 0
    assert.equal(required(fast.irradiance) === 0, dark, 'Light at ' + t + ' s')
    if (dark !== shadow) {
      crossings.push({ dark, hull: fine.temperature, fin: required(fine.finState)[ids[0]].temperature })
      shadow = dark
    }
    peakHullError = Math.max(peakHullError, Math.abs(fast.temperature - fine.temperature))
    for (const id of ids) {
      const delta = required(fast.finState)[id].temperature - required(fine.finState)[id].temperature
      peakFinError = Math.max(peakFinError, Math.abs(delta))
    }
  }
  assert.deepEqual(
    crossings.map((c) => c.dark),
    [true, false],
  )
  const [entry, exit] = crossings
  assert.ok(exit.hull < entry.hull && exit.fin < entry.fin)
  assert.ok(fine.temperature > exit.hull && required(fine.finState)[ids[0]].temperature > exit.fin)
  assert.ok(peakHullError < 0.1, 'Hull drift ' + peakHullError + ' K')
  assert.ok(peakFinError < 0.5, 'Fin drift ' + peakFinError + ' K')
})

await test('opposite contact heat reaches the hull once, including in vacuum', () => {
  const f = start(system(), 2, design({ boost: 0 }))
  const fins = structure(f).fins
  const states = required(f.finState)
  const skin = f.temperature
  const dt = 1 / 60
  let expected = 0
  const radiation = emission * skin ** 4
  for (const [i, fin] of fins.entries()) {
    const state = states[fin.id]
    state.temperature = skin + (i ? 100 : 200)
    const copy = { ...state }
    expected += heatFin(copy, 0, skin, dt, radiation) * 5 * fin.lift
  }
  advanceStructure(f, 0, dt, 0, undefined, radiation)
  const gained = (f.temperature - skin) * structure(f).hullArea * hullCapacity(f)
  assert.ok(gained > 0)
  assert.ok(Math.abs(gained + expected) < 1e-6)
})

await test('the hull limit uses the temperature after fin contact', () => {
  for (const initial of [960.0018, 970]) {
    const f = start(system(), 2, design())
    f.temperature = initial
    const light = loads(f, 0, 0, 0.001, -1, true)
    assert.ok(f.temperature > 960)
    advanceStructure(f, 0, 0.001, 0, undefined, light)
    assert.equal(f.peakHeat, f.temperature)
    assert.equal(f.temperature > 960, initial === 970)
    assert.equal(f.end === 'Thermal failure', initial === 970)
  }
})

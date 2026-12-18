// Shadow experiment. Flight supplies real tank levels, bend and damage.
// Probe each snapshot at the same wind tunnel conditions, without applying a
// second set of forces to the flight. This is a cache test, not a lift polar.
import assert from 'node:assert/strict'
import { required } from '../../src/required.ts'
import { setTankFill } from '../../src/vehicle/inspection.ts'
import { massProperties } from '../../src/flight/rcs.ts'
import { stage, type Flight } from '../../src/flight/sim.ts'
import { compileStructure, structure } from '../../src/flight/structure.ts'
import { fixture, rig, scenarios } from './rig.ts'

type Model = ReturnType<typeof structure>
type Center = ReturnType<typeof massProperties>

function prepare(model: Model) {
  return model.fins.map((fin) => ({
    ...fin,
    probeX: Math.sin(fin.angle),
    probeZ: Math.cos(fin.angle),
  }))
}

// Fixed dynamic pressure of 20 kPa and small transverse flow components.
// Compare direct moments about the current centroid with a reduction about
// the nose followed by one translation of the total moment.
function probe(
  f: Flight,
  fins: Model['fins'] | ReturnType<typeof prepare>,
  center: Center,
  translate = false,
) {
  let x = 0,
    z = 0,
    mx = 0,
    my = 0,
    mz = 0
  for (const fin of fins) {
    const nx = 'probeX' in fin ? fin.probeX : Math.sin(fin.angle)
    const nz = 'probeZ' in fin ? fin.probeZ : Math.cos(fin.angle)
    const bend = f.finState?.[fin.id]?.bend ?? 0
    const force = 20000 * fin.lift * 5 * (0.08 * nx + 0.03 * nz - bend)
    const fx = force * nx,
      fz = force * nz
    x += fx
    z += fz
    const arm = fin.y - (translate ? 0 : center.y)
    mx += arm * fz
    my += (fin.z - (translate ? 0 : center.z)) * fx - (fin.x - (translate ? 0 : center.x)) * fz
    mz -= arm * fx
  }
  if (translate) {
    mx -= center.y * z
    my -= center.z * x - center.x * z
    mz += center.y * x
  }
  return { x, z, mx, my, mz }
}

function fresh(f: Flight) {
  return compileStructure(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
}

function verify(f: Flight) {
  const current = structure(f)
  const center = massProperties(f)
  const snapshot = structuredClone(f)
  const rebuilt = massProperties(snapshot)
  assert.deepEqual(center, rebuilt)
  const reference = probe(snapshot, fresh(snapshot).fins, rebuilt)
  assert.deepEqual(probe(f, current.fins, center), reference)
  const reduced = probe(f, prepare(current), center, true)
  for (const key of ['x', 'z', 'mx', 'my', 'mz'] as const)
    assert.ok(Math.abs(reference[key] - reduced[key]) < 1e-7 + 1e-10 * Math.abs(reference[key]))
  return current
}

// Simulate a tank transfer and independently build the same fuel distribution
// through the editor. Equal total mass must not imply equal moments.
function fill(percent: number) {
  const top = required(setTankFill(fixture(10), '3', percent, false))
  return required(setTankFill(top, '4', 100 - percent, false))
}
const transfer = rig('coast', fill(0)).f
const original = structure(transfer)
const tanks = required(transfer.stages[0].tanks)
const centers = []
const moments = []
for (let percent = 0; percent <= 100; percent++) {
  tanks[0].fuel = (tanks[0].full * percent) / 100
  tanks[1].fuel = (tanks[1].full * (100 - percent)) / 100
  const editor = rig('coast', fill(percent)).f
  const center = massProperties(transfer)
  assert.equal(structure(transfer), original)
  assert.deepEqual(center, massProperties(editor))
  const loads = probe(transfer, original.fins, center)
  assert.deepEqual(loads, probe(editor, fresh(editor).fins, massProperties(editor)))
  centers.push(center.y)
  moments.push(loads.mz)
}
assert.equal(new Set(centers).size, 101)
assert.equal(new Set(moments).size, 101)
console.log({ transferShiftM: centers[100] - centers[0], momentRangeNm: [moments[0], moments[100]] })

for (const scenario of scenarios) {
  const { f, tick, sample } = rig(scenario)
  const initial = massProperties(f)
  let model = verify(f),
    changes = 0,
    burns = 0
  const frames = scenario === 'coast' ? 600 : 95
  for (let i = 0; i < frames; i++) {
    const fuel = f.stages[0].fuel
    tick()
    if (f.stages[0].fuel < fuel) burns++
    const next = verify(f)
    if (next !== model) changes++
    model = next
  }
  assert.equal(changes, scenario === 'coast' ? 0 : 1)
  if (scenario === 'coast') {
    assert.equal(burns, frames)
    const live = massProperties(f)
    const stale = probe(f, model.fins, initial)
    const now = probe(f, model.fins, live)
    assert.ok(Math.abs(stale.mz - now.mz) > 1)
    console.log({
      usedKg: sample().used,
      shiftM: live.y - initial.y,
      staleErrorNm: stale.mz - now.mz,
      liveNm: now.mz,
    })
  }
  console.log({ scenario, frames, burns, changes })
  stage(f)
  assert.notEqual(verify(f), model)
  assert.equal(structure(f).fins.length, 0)
}

const modes = ['baseline', 'fresh', 'reuse', 'prepared'] as const
for (const size of [10, 100, 500, 1000]) {
  const config = fixture(size)
  const samples = modes.map(() => Array<number>())
  const frames = 60
  for (let round = 0; round < 36; round++) {
    let expected: number | undefined
    for (let j = 0; j < modes.length; j++) {
      const index = (round + j) % modes.length
      const mode = modes[index]
      const { f, tick } = rig('coast', config)
      const model = structure(f)
      assert.equal(model.ids.size, size)
      const prepared = prepare(model)
      const initial = f.stages[0].fuel
      let checksum = 0
      const start = performance.now()
      for (let k = 0; k < frames; k++) {
        tick()
        if (mode === 'baseline') continue
        const fins = mode === 'fresh' ? fresh(f).fins : mode === 'reuse' ? structure(f).fins : prepared
        const loads = probe(f, fins, massProperties(f), mode === 'prepared')
        checksum += loads.x + loads.z + loads.mx + loads.my + loads.mz
      }
      const elapsed = ((performance.now() - start) * 1000) / frames
      assert.equal(structure(f), model)
      assert.ok(f.stages[0].fuel < initial && !f.end)
      if (mode !== 'baseline') {
        expected ??= checksum
        assert.ok(Math.abs(checksum - expected) < 1e-8 * Math.abs(expected))
      }
      if (round >= 8) samples[index].push(elapsed)
    }
  }
  for (const [i, values] of samples.entries()) {
    values.sort((a, b) => a - b)
    const percentile = (p: number) => +values[Math.ceil(values.length * p) - 1].toFixed(2)
    console.log(JSON.stringify({ size, mode: modes[i], medianUs: percentile(0.5), p95Us: percentile(0.95) }))
  }
}

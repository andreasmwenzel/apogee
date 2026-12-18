import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import {
  advanceStructure,
  compileStructure,
  flex,
  heatFin,
  jointFailure,
  structure,
} from '../src/flight/structure.ts'
import { compose, spine } from '../src/vehicle/assembly.ts'
import { design } from '../src/vehicle/parts.ts'
import { rig } from '../tests/harness/rig.ts'
import { required } from '../src/required.ts'

// Synthetic axial stacks keep one rigid body and one powered pump circuit.
// Each repeated tank carries a pair of independent fins.
function fixture(size: number) {
  const c = design({ boost: 0 })
  const [pod, upperTank, upperEngine, tank, engine] = spine(c)
  const tanks = Array.from({ length: Math.floor((size - 4) / 3) }, () => structuredClone(tank))
  for (let i = 0; i < (size - 4) % 3; i++) tanks.push({ ...tank, sides: [] })
  return compose(c, [pod, upperTank, upperEngine, ...tanks, engine])
}

function summary(samples: number[]) {
  samples.sort((a, b) => a - b)
  return [0.5, 0.95, 1].map((p) => +samples[Math.ceil(p * samples.length) - 1].toFixed(4))
}
function batch(fn: () => void, repeat = 1) {
  const samples = []
  for (let i = 0; i < 40; i++) {
    const t = performance.now()
    for (let j = 0; j < repeat; j++) fn()
    if (i >= 10) samples.push((performance.now() - t) / repeat)
  }
  return summary(samples)
}
console.log(
  'Times in ms: median, p95, maximum. Heap delta in bytes after collection when --expose-gc is set.',
)
for (const size of [10, 100, 500, 1000]) {
  const config = fixture(size)
  const test = rig('load', config)
  const model = structure(test.f)
  assert.equal(model.ids.size, size)
  const states = Object.values(required(test.f.finState)).map((s) => ({ ...s }))
  const dt = 1 / 60
  const compile = batch(() => compileStructure(config, 2), 5)
  const heat = batch(() => {
    for (const s of states) heatFin(s, 100000, 300, dt)
  }, 10)
  const bending = batch(() => {
    for (const s of states) flex(s, 90000, dt, 1)
  }, 10)
  const damage = batch(() => {
    for (const s of states) jointFailure(s, 90000, dt)
  }, 10)
  const pump = batch(() => test.pump(), 100)
  const ticks: number[] = [],
    bursts: number[] = []
  for (let n = 0; n < 15; n++) {
    const r = rig('load', config)
    const original = structure(r.f)
    for (let i = 0; i < 30; i++) {
      const t = performance.now()
      r.tick()
      if (n >= 5) ticks.push(performance.now() - t)
    }
    assert.equal(structure(r.f), original)
    for (const s of Object.values(required(r.f.finState)))
      Object.assign(s, { temperature: 800, damage: 0.999, bend: 0 })
    r.f.q = 150000
    const t = performance.now()
    advanceStructure(r.f, 0, dt)
    if (n >= 5) bursts.push(performance.now() - t)
    assert.equal(r.f.finLosses?.length, states.length)
    assert.equal(structure(r.f).fins.length, 0)
  }
  const session = createSession()
  session.state.f = test.f
  const saved = session.snapshot()
  global.gc?.()
  const heap = process.memoryUsage().heapUsed
  const restore = batch(() => {
    session.state.f = createSession({ checkpoint: saved }).state.f
  })
  global.gc?.()
  const retained = global.gc ? process.memoryUsage().heapUsed - heap : null
  console.log(
    JSON.stringify({
      size,
      fins: states.length,
      compile,
      heat,
      bending,
      damage,
      pump,
      coupled: summary(ticks),
      burst: summary(bursts),
      restore,
      retained,
    }),
  )
}

// Keep the compiled geometry and aerodynamic loads in both runs. In the
// comparison run only, omit local integration as on a pre-binding flight.
const stock = design()
for (const mode of ['ascent', 'coast', 'warp'] as const) {
  for (const local of [false, true]) {
    const times: number[] = []
    for (let n = 0; n < 25; n++) {
      const session = createSession()
      const f = rig('coast', stock).f
      session.state.f = f
      if (!local) delete f.finState
      const air = mode === 'ascent'
      f.y = f.b.R + (air ? 10000 : 100000)
      f.vy = air ? 250 : 0
      f.vx = air ? 0 : Math.sqrt(f.b.mu / f.y)
      f.throttle = air ? 1 : 0
      f.pitch = air ? 0 : Math.PI / 2
      session.state.warp = mode === 'warp' ? 100 : 1
      const t = performance.now()
      for (let k = 0; k < 600; k++) session.tick()
      if (n >= 5) times.push(performance.now() - t)
      assert.ok(!f.end && !f.finLosses && Number.isFinite(f.y))
    }
    console.log(JSON.stringify({ mode, local, msPer600Ticks: summary(times) }))
  }
}

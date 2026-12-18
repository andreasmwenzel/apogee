// Run on the production integrator without graphics or saved player state.
// Vary fin count and clock mode separately. A tick at maximum warp must
// actually advance 100,000/60 seconds, even on the large fixture.
import { createSession } from '../../src/flight/session.ts'
import { measure, start } from '../../src/flight/sim.ts'
import { structure } from '../../src/flight/structure.ts'
import { compose, spine } from '../../src/vehicle/assembly.ts'
import { design } from '../../src/vehicle/parts.ts'

export function flightCost() {
  const rows = []
  for (const count of [1, 32, 332]) {
    const base = design({ boost: 0 })
    const [pod, upperTank, upperEngine, tank, engine] = spine(base)
    const config = compose(base, [
      pod,
      upperTank,
      upperEngine,
      ...Array.from({ length: count }, () => structuredClone(tank)),
      engine,
    ])
    for (const mode of ['air', 'coast', 'warp']) {
      const samples = []
      const warp = mode === 'warp' ? 100000 : 1
      const ticks = mode === 'warp' ? 2 : 120
      for (let i = 0; i < 21; i++) {
        const session = createSession()
        const f = start(session.state.bodies, 2, config)
        session.state.f = f
        if (mode === 'air') {
          f.y += 10000
          f.vy = 350
          f.pitch = 0.08
        } else {
          Object.assign(f, { x: 0, y: f.b.R + 2500000, z: 0, vy: 0, vz: 0, throttle: 0, orbit: true })
          f.vx = measure(f).circular
        }
        session.state.warp = warp
        const before = f.t
        const begin = performance.now()
        for (let k = 0; k < ticks; k++) session.tick()
        const cost = (performance.now() - begin) / ticks
        if (
          f.end ||
          f.finLosses ||
          structure(f).fins.length !== 2 * count ||
          Math.abs(f.t - before - (warp * ticks) / 60) > 1e-6
        )
          throw Error('Incomplete ' + mode + ' run')
        if (i >= 6) samples.push(cost)
      }
      samples.sort((a, b) => a - b)
      rows.push({ fins: 2 * count, mode, medianMicroseconds: Math.round(samples[7] * 1000) })
    }
  }
  return rows
}

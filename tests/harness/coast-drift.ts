// Long rails coast. Chains 5 s elliptic drift steps, as rails warp does at its
// thermal sampling limit, and compares the result with one closed-form coast
// from the starting state. The gap is the rounding drift of stepped orbits.
//
//   npm run harness:coast -- --years 100
//
// A hundred years of both orbits take about ten minutes.
import { parseArgs } from 'node:util'
import { drift, coast } from '../../src/flight/kepler.ts'
import { defaults, measure, start, type OrbitalState } from '../../src/flight/sim.ts'
import { system, type Body } from '../../src/world/system.ts'

const { values } = parseArgs({ options: { years: { type: 'string', default: '10' } } })
const years = Number(values.years)
const year = 365 * 86400
const marks = [1, 3, 10, 30, 100, 300, 1000].filter((y) => y < years).concat(years)

function run(name: string, b: Body, r: number, e: number) {
  const v = Math.sqrt((b.mu * (1 + e)) / r)
  // drift() reads the ship's primary from a full flight.
  const f = Object.assign(start(bodies, b.id, defaults), {
    x: 0,
    y: r,
    z: 0,
    vx: v * 0.999,
    vy: 0,
    vz: v * 0.0447,
  })
  const initial: OrbitalState = { b, x: 0, y: r, z: 0, vx: f.vx, vy: 0, vz: f.vz }
  const a = 1 / (2 / r - (f.vx ** 2 + f.vz ** 2) / b.mu)
  const period = 2 * Math.PI * Math.sqrt(a ** 3 / b.mu)
  let t = 0
  const rows = []
  for (const mark of marks) {
    while (t < mark * year) {
      drift(f, measure(f), 5)
      t += 5
    }
    const exact = { ...initial }
    coast(exact, measure(exact), t % period)
    rows.push({
      orbit: name,
      years: mark,
      orbits: Math.floor(t / period),
      'error (m)': Math.hypot(f.x - exact.x, f.y - exact.y, f.z - exact.z).toExponential(2),
    })
  }
  console.table(rows)
}

const bodies = system()
const terra = bodies[2]
run('Low Terra, 100 km, e 0.05', terra, terra.R + 100e3, 0.05)
run('Sol at Terra distance, e 0.1', bodies[0], terra.D, 0.1)

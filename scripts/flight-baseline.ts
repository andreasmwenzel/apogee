import { createSession } from '../src/flight/session.ts'
import { design } from '../src/vehicle/parts.ts'
import { spine, compose } from '../src/vehicle/assembly.ts'
import { impact } from '../src/flight/impact.ts'
import { stage } from '../src/flight/propulsion.ts'
import { start, system } from '../src/flight/sim.ts'
const stock = design()
const nodes = spine(stock)
const tank = nodes.find((n) => n.slot === 'tank')
if (!tank) throw Error('Tank')
const large = compose(stock, [
  ...nodes.slice(0, 2),
  ...Array.from({ length: 32 }, () => ({ ...tank, sides: tank.sides.filter((s) => s.slot === 'fins') })),
  ...nodes.slice(3),
])
const asymmetric = structuredClone(stock)
asymmetric.mounts = [{ index: 0, angle: 1, at: 0.5 }]
for (const config of [stock, asymmetric, large]) {
  const times = []
  for (let n = 0; n < 14; n++) {
    const s = createSession()
    s.state.f = start(s.state.bodies, 2, config, false)
    s.state.f.y += 10000
    s.state.f.vy = 250
    const t = performance.now()
    for (let i = 0; i < 600; i++) s.tick()
    if (s.state.f.end) throw Error(s.state.f.end)
    if (n >= 3) times.push(performance.now() - t)
  }
  console.log(
    spine(config).length,
    times.sort((a, b) => a - b).map((x) => x.toFixed(2)),
  )
}
const f = start(system(), 2, stock, false)
stage(f)
impact(f, 15, -15)
console.log(
  f.stages.map((s) => s.name),
  f.touchdown?.damage,
  f.end,
)

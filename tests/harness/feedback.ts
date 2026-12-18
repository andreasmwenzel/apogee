// A pitch-only rig, free to rotate and accelerate along a fixed flight path.
// Failed roots fold out of the flow but stay attached. The separate structure
// harness covers actual detachment and recompilation.
import { massProperties } from '../../src/flight/rcs.ts'
import { flex, heatFin, jointFailure, structure } from '../../src/flight/structure.ts'
import { required } from '../../src/required.ts'
import { fixture, rig } from './rig.ts'

const levels = ['rigid', 'flex', 'thermal', 'linked'] as const
type Level = (typeof levels)[number]
const layouts = ['part', 'system', 'hybrid', 'moments'] as const
type Layout = (typeof layouts)[number]

function experiment(
  size: number,
  level: Level,
  layout: Layout,
  speed = 700,
  backup = false,
  reverse = false,
) {
  const { f } = rig('coast', fixture(size))
  const model = structure(f)
  const stage = f.stages[0]
  const initial = stage.fuel
  // This stack drains a single group proportionally. Interpolate the
  // first and second moments about the nose, never the centroid itself.
  // Independent reservoirs would need independent contributions.
  if (stage.tanks || initial !== stage.full) throw Error('Expected one full fuel group')
  const full = massProperties(f)
  stage.fuel = 0
  const dry = massProperties(f)
  stage.fuel = initial
  const dryFirst = dry.mass * dry.y
  const drySecond = dry.pitch + dryFirst * dry.y
  const firstPerKg = (full.mass * full.y - dryFirst) / initial
  const secondPerKg = (full.pitch + full.mass * full.y ** 2 - drySecond) / initial
  function moments() {
    const mass = dry.mass + stage.fuel
    const y = (dryFirst + firstPerKg * stage.fuel) / mass
    const pitch = drySecond + secondPerKg * stage.fuel - mass * y * y
    return { mass, y, pitch }
  }
  let angle = 0.16,
    rate = 0,
    time = 0,
    firstLoss = -1,
    failures = 0
  const fins = model.fins.map((fin) => ({
    state: required(f.finState?.[fin.id]),
    normal: Math.sin(fin.angle),
    y: fin.y,
    area: fin.lift * 5,
    pressure: 0,
    flux: 0,
    exchange: 0,
    torque: 0,
    drag: 0,
  }))
  const order = reverse ? [...fins].reverse() : fins
  const flexible = level !== 'rigid',
    hot = level === 'thermal' || level === 'linked'
  const power = () => fins[1].state.damage < 1 || (backup && fins[0].state.damage < 1)
  let q = 0,
    heat = 0,
    center = 0,
    flow = 0
  function aerodynamics(fin: (typeof fins)[number]) {
    const arm = fin.y - center
    const incidence = Math.max(-1, Math.min(1, (flow - (rate * arm) / speed) * fin.normal - fin.state.bend))
    const force = q * fin.area * incidence
    fin.torque = arm * force * fin.normal
    fin.drag = q * fin.area * (0.03 + incidence * incidence)
    fin.pressure = q * Math.max(0.05, 1 + 1.6 * incidence)
    fin.flux = heat * Math.max(0.1, 1 + 2 * incidence)
  }
  function thermal(fin: (typeof fins)[number]) {
    heatFin(fin.state, fin.flux + fin.exchange, 300, dt)
  }
  function damage(fin: (typeof fins)[number]) {
    if (jointFailure(fin.state, fin.pressure, dt)) {
      failures++
      if (firstLoss < 0) firstLoss = time + dt
    }
  }
  let dt = 0
  function tick(step: number, verify = false) {
    dt = step
    const mass = layout === 'moments' ? moments() : massProperties(f)
    if (verify && layout === 'moments') {
      const ref = massProperties(f)
      for (const k of ['mass', 'pitch', 'y'] as const)
        if (Math.abs(mass[k] - ref[k]) > 1e-10 * Math.abs(ref[k])) throw Error('Moment mismatch: ' + k)
    }
    center = mass.y
    flow = Math.sin(angle)
    const density = 0.1
    q = 0.5 * density * speed * speed
    heat = 1.74e-4 * Math.sqrt(density / 0.45) * speed ** 3
    const burn = power() ? Math.min(stage.fuel, 130 * dt) : 0
    // A synthetic heat link between opposing fins on each tank. Both ends
    // read the old temperatures before either local integrator can write.
    if (level === 'linked') {
      for (let i = 0; i < fins.length; i += 2) {
        const a = fins[i],
          b = fins[i + 1]
        a.exchange =
          a.state.damage >= 1 || b.state.damage >= 1 ? 0 : 450 * (b.state.temperature - a.state.temperature)
        b.exchange = -a.exchange
      }
    }
    if (layout === 'system') {
      for (const fin of order) if (fin.state.damage < 1) aerodynamics(fin)
      if (flexible) for (const fin of order) if (fin.state.damage < 1) flex(fin.state, fin.pressure, dt, 1)
      if (hot) {
        for (const fin of order) if (fin.state.damage < 1) thermal(fin)
        for (const fin of order) if (fin.state.damage < 1) damage(fin)
      }
    } else {
      for (const fin of order) {
        if (fin.state.damage >= 1) continue
        aerodynamics(fin)
        if (flexible) flex(fin.state, fin.pressure, dt, 1)
        if (hot) thermal(fin)
        if (hot && layout !== 'hybrid') damage(fin)
      }
      if (hot && layout === 'hybrid') for (const fin of order) if (fin.state.damage < 1) damage(fin)
    }
    // Reduce in assembly order. Failure affects the next interval, including
    // the feed circuit. No part observes a half-updated vehicle.
    let torque = 0,
      drag = q * 3
    for (const fin of fins) {
      torque += fin.torque
      drag += fin.drag
      fin.torque = fin.drag = 0
    }
    rate += (torque / mass.pitch) * dt
    angle += rate * dt
    speed += (burn * 3100 - drag * dt) / mass.mass
    stage.fuel -= burn
    time += dt
  }
  function read() {
    return {
      angle,
      rate,
      speed,
      used: initial - stage.fuel,
      failures,
      firstLoss,
      powered: power(),
      states: fins.map((fin) => ({ ...fin.state })),
    }
  }
  return { tick, read }
}

export function run(
  size: number,
  level: Level,
  layout: Layout,
  hz = 60,
  speed = 700,
  backup = false,
  reverse = false,
) {
  const test = experiment(size, level, layout, speed, backup, reverse)
  for (let i = 0; i < 4 * hz; i++) test.tick(1 / hz, true)
  return test.read()
}

export function benchmark() {
  const rows = []
  for (const size of [10, 100, 500, 1000]) {
    const samples = levels.flatMap((level) =>
      layouts.map((layout) => ({ level, layout, values: Array<number>() })),
    )
    for (let n = 0; n < 30; n++) {
      for (let j = 0; j < samples.length; j++) {
        const { level, layout, values } = samples[(j + n) % samples.length]
        const { tick, read } = experiment(size, level, layout)
        const start = performance.now()
        for (let k = 0; k < 120; k++) tick(1 / 60)
        const us = (1000 * (performance.now() - start)) / 120
        const result = read()
        if (!Number.isFinite(result.angle) || result.failures || !result.used)
          throw Error('Invalid steady run')
        if (n >= 6) values.push(us)
      }
    }
    for (const { level, layout, values } of samples) {
      values.sort((a, b) => a - b)
      rows.push({ size, level, layout, median: +values[11].toFixed(2), p95: +values[22].toFixed(2) })
    }
  }
  return rows
}

import { advancePipes, cloneSupply, pipeFlow, plumbed } from './pipe-flow.ts'
import { advancePump, hasPump, pumpRates } from './pump.ts'
import type { StageAction } from '../vehicle/staging.ts'
import type { Body } from '../world/system.ts'
import { build, complete, type Design } from '../vehicle/parts.ts'
import type { Stage } from '../vehicle/assembly.ts'
import type { Flight } from './sim.ts'
import { bindStructure } from './structure.ts'
import { required } from '../required.ts'
import { parallel } from '../vehicle/assembly.ts'
import { G0 } from './orbital-math.ts'

export const stageMass = (s: Stage) => s.dry + s.fuel + (s.rcs?.reduce((sum, b) => sum + b.fuel, 0) ?? 0)
// Ambient density approximates pressure relative to Terra sea level.
// Rated vacuum thrust determines mass flow even as exhaust performance falls.
export const efficiency = (engine: { seaIsp?: number; isp: number }, rho: number) =>
  Math.max(0, 1 - ((1 - (engine.seaIsp ?? engine.isp * 0.885) / engine.isp) * rho) / 1.225)
export function pipeThrust(flow: ReturnType<typeof pipeFlow>, rho: number) {
  let thrust = 0
  for (const [stage, burn] of flow.burns) thrust += burn * G0 * stage.isp * efficiency(stage, rho)
  return thrust
}

export function availableThrust(stack: Stage[], rho: number, active?: Stage[]) {
  if (plumbed(stack)) return pipeThrust(pipeFlow(stack, 1), rho)
  if (hasPump(stack)) return pumpThrust(pumpRates(stack, 1), rho)
  return (active ?? engines(stack)).reduce((total, s) => total + s.force * efficiency(s, rho), 0)
}

export function performanceAt(config: Design, body: Body) {
  const stack = build(config),
    performance = stats(stack)
  const ratio = availableThrust(stack, body.rho) / (performance.mass * body.gravity)
  return { ...performance, ratio, stack }
}

export function draftPerformance(config: Design, body: Body) {
  return complete(config) ? performanceAt(config, body) : null
}

export function stats(stages: Stage[]) {
  let mass = 0,
    dv = 0
  for (const s of [...stages].reverse()) {
    mass += stageMass(s)
    dv += s.isp * G0 * Math.log(mass / (mass - s.fuel))
  }
  // The core can burn alongside the side boosters. Split the vacuum
  // budget wherever an engine runs dry and discard spent booster mass.
  if (plumbed(stages)) dv = pipeBudget(cloneSupply(stages), mass)
  else if (hasPump(stages) || (parallel(stages[0]) && !stages[0].airStart)) dv = parallelBudget(stages, mass)
  return { mass, dv, thrust: availableThrust(stages, 0) }
}
export function pumpThrust(rates: ReturnType<typeof pumpRates>, rho: number) {
  const { from, to, sourceBurn, targetBurn } = rates
  return G0 * (sourceBurn * from.isp * efficiency(from, rho) + targetBurn * to.isp * efficiency(to, rho))
}

export function engines(s: Stage[]) {
  if (plumbed(s)) return [...pipeFlow(s, 1).burns.keys()]
  if (hasPump(s)) {
    const { from, sourceBurn, targetBurn } = pumpRates(s, 1)
    return s.slice(0, 2).filter((stage) => (stage === from ? sourceBurn : targetBurn) > 0)
  }
  return s
    .slice(0, parallel(s[0]) && !s[0].airStart ? 2 : 1)
    .filter((e) => !e.waiting && e.fuel > 0 && e.force > 0)
}
// Each full/empty boundary changes the burn rates. Predict only to the
// next separation, then price the rest with the detached tanks removed.
function pipeBudget(stack: Stage[], mass: number, requested = Infinity) {
  delete stack[0].waiting
  let total = 0
  while (stack[0].fuel > 0 && requested > total) {
    const flow = pipeFlow(stack, 1)
    const rate = [...flow.burns.values()].reduce((a, b) => a + b, 0)
    if (!rate || flow.limit <= 0) break
    const ve = pipeThrust(flow, 0) / rate
    const dt = Math.min(flow.limit, (-mass * Math.expm1((total - requested) / ve)) / rate)
    advancePipes(stack, flow, dt)
    total += ve * Math.log(mass / (mass - rate * dt))
    mass -= rate * dt
    if (dt < flow.limit) break
  }
  return Number.isFinite(requested) ? total : total + stats(stack.slice(1)).dv
}

function parallelBudget(stages: Stage[], mass: number, requested = Infinity) {
  const stack = stages.map((s) => ({ ...s }))
  // Budget assumes pending motors will eventually be ignited.
  delete stack[0].waiting
  let total = 0
  while (parallel(stack[0]) && stack[0].fuel > 1e-7 && requested > total) {
    if (hasPump(stack)) {
      const rates = pumpRates(stack, 1)
      const rate = rates.sourceBurn + rates.targetBurn
      if (!rate) break
      const ve = pumpThrust(rates, 0) / rate
      const dt = Math.min(rates.limit, (-mass * Math.expm1((total - requested) / ve)) / rate)
      advancePump(rates, dt)
      total += ve * Math.log(mass / (mass - rate * dt))
      mass -= rate * dt
      if (dt < rates.limit) break
      continue
    }
    const active = engines(stack)
    const flow = active.map((s) => s.force / (G0 * s.isp))
    const rate = flow.reduce((a, b) => a + b)
    const ve = active.reduce((n, s) => n + s.force, 0) / rate
    const dt = Math.min(
      ...active.map((s, i) => s.fuel / flow[i]),
      (mass * (1 - Math.exp((total - requested) / ve))) / rate,
    )
    if (dt < 1e-10) break
    active.forEach((s, i) => (s.fuel = Math.max(0, s.fuel - dt * flow[i])))
    total += ve * Math.log(mass / (mass - rate * dt))
    mass -= rate * dt
  }
  if (Number.isFinite(requested)) {
    stages.forEach((s, i) => (s.fuel = stack[i].fuel))
    return total
  }
  return total + stats(stack.slice(1)).dv
}

export function stage(f: Flight) {
  if (f.stages.length === 1 && f.podSeparator && !f.capsule) {
    // The unpowered pod was included in the last stage's dry mass.
    // Both halves keep the velocity and attitude they had at separation.
    f.stages.push({ name: 'Command pod', dry: f.podMass, fuel: 0, full: 0, force: 0, isp: 1 })
    f.capsule = true
    f.shield = 48
    f.gear = f.auto = f.align = false
    f.throttle = 0
  }
  if (f.stages.length < 2) return
  const spent = required(f.stages.shift())
  bindStructure(f)
  if (spent.rcs) {
    delete f.jets
    if (!f.stages.some((s) => s.rcs?.some((b) => b.fuel))) f.rcs = false
  }
  if (f.testFlight)
    f.testFlight.separations.push({ t: f.t, name: spent.name, fuel: spent.fuel, full: spent.full })
  f.event = spent.name + ' separated'
}

export function spendDeltaV(f: Flight, dv: number) {
  if (!(dv > 0 && stats(f.stages).dv >= dv)) return false
  delete f.stages[0].waiting
  while (plumbed(f.stages) && dv > 1e-6) {
    dv -= pipeBudget(
      f.stages,
      f.stages.reduce((n, s) => n + stageMass(s), 0),
      dv,
    )
    if (dv <= 1e-6) return true
    if (f.stages.length === 1) return false
    stage(f)
  }
  if (hasPump(f.stages) || (parallel(f.stages[0]) && !f.stages[0].airStart)) {
    dv -= parallelBudget(f.stages, stats(f.stages).mass, dv)
    if (dv > 1e-6) stage(f)
  }
  while (dv > 1e-6) {
    const e = f.stages[0],
      mass = stats(f.stages).mass,
      ve = G0 * e.isp
    const used = Math.min(e.fuel, mass * (1 - Math.exp(-dv / ve)))
    dv -= ve * Math.log(mass / (mass - used))
    e.fuel -= used
    if (dv > 1e-6) stage(f)
  }
  return true
}

export function matchVelocity(f: Flight, vx: number, vy: number, vz: number) {
  const dv = Math.hypot(vx - f.vx, vy - f.vy, vz - f.vz)
  if (dv > 1e-6 && !spendDeltaV(f, dv)) return false
  Object.assign(f, { vx, vy, vz })
  return true
}

export function fireStageGroup(f: Flight, group: StageAction[]) {
  const messages = []
  const stack = f.stages
  const before = stack.length
  const coreRunning = stack[0].airStart === false
  // Firing an upper joint releases everything below it, including
  // lower stages whose commands were moved later in the sequence.
  const target = Math.min(before, ...group.flatMap((a) => (a.kind === 'drop' ? [a.rank] : [])))
  while (!f.capsule && stack.length > target) {
    stage(f)
    messages.push(f.event)
    f.thrust = 0
  }
  const dropped = target < before
  if (dropped && !f.capsule) {
    const active = stack[0]
    if (!active.armed && !(coreRunning && target === before - 1)) active.waiting = true
    delete active.armed
  }
  for (const a of group) {
    if (a.kind === 'deploy') {
      required(f.chutes.find((p) => p.index === a.pack)).deployed = true
      f.chuteDeployed = true
      messages.push(a.part + ' deployed')
    }
    if (a.kind !== 'ignite' || a.rank > target) continue
    const index = target - a.rank
    if (index === 0) delete stack[0].waiting
    else if (index === 1 && stack[0].airStart !== undefined) {
      stack[0].airStart = false
      stack[0].early = false
    } else {
      // A covered nozzle cannot fire through the attached stage.
      stack[index].armed = true
      messages.push(a.part + ' armed until separation')
      continue
    }
    messages.push(a.part + ' activated')
  }
  if (dropped && stack[0].waiting) {
    f.auto = false
    messages.push('Coasting')
  }
  f.event = ''
  return { dropped, message: messages.join(' · ') }
}

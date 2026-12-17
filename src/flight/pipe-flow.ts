import { parallel, type Stage } from '../vehicle/assembly.ts'
import { fuelPump, type Reservoir } from '../vehicle/plumbing.ts'
import { G0 } from './orbital-math.ts'

export function plumbed(stack: Stage[]) {
  return !!stack[0]?.tanks || (parallel(stack[0]) && !!stack[1]?.tanks)
}

// Keep existing refuel, rendezvous and manoeuvre commands stage-based.
// Distribute only their delta, leaving individual tank levels intact.
export function balance(stage: Pick<Stage, 'fuel' | 'full' | 'tanks'>) {
  if (!stage.tanks) return
  const held = stage.tanks.reduce((n, t) => n + t.fuel, 0)
  const delta = stage.fuel - held
  if (Math.abs(delta) < 1e-8) return
  for (const tank of stage.tanks) {
    if (delta < 0) tank.fuel *= stage.fuel / held
    else tank.fuel += ((tank.full - tank.fuel) * delta) / (stage.full - held)
  }
}

interface Flow {
  stage: Stage
  tank: Reservoir
  burn: number
  change: number
  incoming: number
  sent: number
}

// Resolve every inlet against the same starting state. At a full recipient,
// matching pumps split the space made by the recipient's engine equally.
export function pipeFlow(stack: Stage[], throttle: number) {
  const ports = new Map<number, Flow>()
  const burns = new Map<Stage, number>()
  for (const [i, stage] of stack.entries()) {
    const firing = !stage.waiting && (i === 0 || (i === 1 && stack[0].airStart === false))
    const demand = firing && stage.force ? (stage.force * throttle) / (G0 * stage.isp) : 0
    if (!stage.tanks) {
      if (demand && stage.fuel > 0) burns.set(stage, demand)
      continue
    }
    // Axial tanks share an engine. Each radial copy owns its own engine.
    const available = stage.tanks.filter((t) => t.fuel > 0).reduce((sum, t) => sum + t.full, 0)
    for (const tank of stage.tanks) {
      const burn = parallel(stage)
        ? demand / stage.tanks.length
        : available
          ? tank.fuel
            ? (demand * tank.full) / available
            : 0
          : (demand * tank.full) / stage.full
      ports.set(tank.id, { stage, tank, burn, change: 0, incoming: 0, sent: 0 })
    }
  }
  const links: { source: Flow; target: Flow; rate: number }[] = []
  for (const source of ports.values()) {
    if (throttle && source.tank.fuel <= 0) continue
    for (const id of source.tank.outlets) {
      const target = ports.get(id)
      if (!target) continue
      links.push({ source, target, rate: fuelPump.rate })
      target.incoming++
    }
  }
  // During a coast a full intermediate tank can accept what it forwards,
  // and a dry one can forward only what it receives. Propagate bottlenecks
  // through the links before choosing the next empty/full boundary.
  if (!throttle) {
    for (let pass = 0; ; pass++) {
      for (const port of ports.values()) port.sent = port.change = 0
      for (const link of links) {
        link.source.sent += link.rate
        link.target.change += link.rate
      }
      let changed = false
      for (const link of links) {
        const { source, target } = link
        let factor = 1
        if (!source.tank.fuel && source.sent > source.change) factor = source.change / source.sent
        if (target.tank.fuel >= target.tank.full && target.change > target.sent)
          factor = Math.min(factor, target.sent / target.change)
        if (factor < 1 && link.rate > 0) {
          // A branched cycle can keep reducing its own supply indefinitely.
          // After a full traversal, close any still-infeasible outlet for
          // this interval. Every further pass then removes at least one edge.
          link.rate = pass < ports.size ? link.rate * factor : 0
          changed = true
        }
      }
      if (!changed) break
    }
  } else
    for (const { source, target } of links) {
      const rate =
        target.tank.fuel >= target.tank.full
          ? Math.min(fuelPump.rate, target.burn / target.incoming)
          : fuelPump.rate
      source.sent += rate
      target.change += rate
    }
  let limit = Infinity
  for (const flow of ports.values()) {
    const { stage, tank } = flow
    const burn = tank.fuel > 0 ? flow.burn : Math.min(flow.burn, flow.change)
    if (burn) burns.set(stage, (burns.get(stage) ?? 0) + burn)
    flow.change -= burn + flow.sent
    if (Math.abs(flow.change) < 1e-10) flow.change = 0
    if (flow.change < 0) limit = Math.min(limit, -tank.fuel / flow.change)
    if (flow.change > 0) limit = Math.min(limit, (tank.full - tank.fuel) / flow.change)
  }
  for (const [stage, burn] of burns) if (!stage.tanks) limit = Math.min(limit, stage.fuel / burn)
  return { ports, burns, limit }
}

export function advancePipes(stack: Stage[], flow: ReturnType<typeof pipeFlow>, seconds: number) {
  for (const { tank, change } of flow.ports.values()) {
    const fuel = tank.fuel + change * seconds
    tank.fuel = fuel < 1e-8 ? 0 : tank.full - fuel < 1e-8 ? tank.full : fuel
  }
  for (const stage of stack) {
    if (stage.tanks) stage.fuel = stage.tanks.reduce((sum, t) => sum + t.fuel, 0)
    else {
      const rate = flow.burns.get(stage) ?? 0
      if (rate) stage.fuel = seconds >= stage.fuel / rate ? 0 : stage.fuel - rate * seconds
    }
  }
}

export function cloneSupply(stack: Stage[]) {
  return stack.map((s) => ({ ...s, ...(s.tanks && { tanks: s.tanks.map((t) => ({ ...t })) }) }))
}

export function pipeSeconds(stack: Stage[], throttle: number) {
  if (!throttle) return Infinity
  const copy = cloneSupply(stack)
  let seconds = 0
  while (copy[0].fuel > 0) {
    const flow = pipeFlow(copy, throttle)
    if (!flow.burns.size || !Number.isFinite(flow.limit) || flow.limit <= 0) return Infinity
    advancePipes(copy, flow, flow.limit)
    seconds += flow.limit
  }
  return seconds
}

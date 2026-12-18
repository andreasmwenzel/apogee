import type { Side, StackNode } from '../vehicle/parts.ts'
import type { Flight } from './sim.ts'
import { bindStructure, liveNodes } from './structure.ts'
import { stageMass } from './propulsion.ts'
import { parts } from '../vehicle/catalog.ts'
import { capsuleMass, compile, compose, parallel, partOf, radial, separatorOf } from '../vehicle/assembly.ts'

// A critically damped strut compresses by v*t*exp(-omega*t) on impact.
// Solve for the first stroke limit, if reached, to pass the residual speed
// into the hull. The spring rate caps out at the load of a 12 tonne lander.
export interface Touchdown {
  body?: number
  t?: number
  speed: number
  vertical?: number
  damage?: { name: string; copies: number; reason: string; speed: number }[]
  suspension?: ReturnType<typeof suspension>
}
export const stroke = 0.65
export function gearFrequency(mass: number) {
  return 10 * Math.min(1, Math.sqrt(12000 / mass))
}
export function suspension(mass: number, vertical: number, alignment: number) {
  const omega = gearFrequency(mass) * alignment
  const peak = vertical / (omega * Math.E)
  let residual = 0
  if (peak > stroke) {
    let lo = 0,
      hi = 1 / omega
    for (let i = 0; i < 32; i++) {
      const t = (lo + hi) / 2
      if (vertical * t * Math.exp(-omega * t) < stroke) lo = t
      else hi = t
    }
    residual = vertical * (1 - omega * hi) * Math.exp(-omega * hi)
  }
  return {
    compression: Math.min(1, peak / stroke),
    absorbed: (mass * (vertical ** 2 - residual ** 2)) / 2,
    residual,
    bottomed: peak > stroke,
  }
}

// Build a separate live hull so a damaged flight never overwrites its blueprint.
// Reuse the remaining fuel fraction and ignition state, even after a relaunch.
function rebuild(f: Flight, nodes: StackNode[]) {
  const hull = compose(f.config, nodes)
  f.hull = hull
  f.podMass = capsuleMass(hull)
  f.podSeparator = nodes[0].separator != null
  f.chutes = f.chutes.filter((p) => nodes[0].sides.some((m) => m.index === p.index))
  f.parachute = !!f.chutes.length
  if (nodes.length === 1) {
    f.capsule = true
    f.shield ??= 48
    f.stages = [{ name: 'Command pod', dry: f.podMass, fuel: 0, full: 0, force: 0, isp: 1 }]
    return
  }
  const before = f.stages
  f.stages = compile(hull)
  for (const stage of f.stages) {
    // Stages run from the bottom up. If an engine was crushed, match the
    // closest engine below the surviving tanks, even when several were lost.
    const old = before.findLast((s) =>
      parallel(stage)
        ? parallel(s)
        : !parallel(s) &&
          (stage.force
            ? s.node === stage.node
            : s.node != null && stage.node != null && s.node >= stage.node),
    )
    if (!old) continue
    stage.fuel = old.full ? (stage.full * old.fuel) / old.full : 0
    if (stage.tanks && old.tanks) {
      for (const tank of stage.tanks) tank.fuel = old.tanks.find((t) => t.id === tank.id)?.fuel ?? 0
      stage.fuel = stage.tanks.reduce((sum, t) => sum + t.fuel, 0)
    }
    if (stage.rcs) {
      for (const block of stage.rcs) {
        const previous = old.rcs?.find((b) => b.id === block.id)
        block.fuel = previous?.fuel ?? 0
      }
    }
    if (old.armed) stage.armed = true
    if (old.waiting) stage.waiting = true
    if (parallel(stage)) {
      stage.airStart = old.airStart
      stage.early = old.early
    } else stage.split = old.split
  }
}

export function impact(f: Flight, speed: number, vertical: number) {
  const report: Touchdown & { damage: NonNullable<Touchdown['damage']> } = {
    speed,
    vertical,
    body: f.b.id,
    t: f.t,
    damage: [],
  }
  f.touchdown = report
  const alignment = Math.cos(f.pitch)
  let remaining = speed
  function lose(name: string, reason = 'Crushed', copies = 1) {
    report.damage.push({ name, copies, reason, speed: remaining })
  }
  const gearContact = !!f.gear
  if (gearContact) {
    const lateral = Math.sqrt(Math.max(0, speed ** 2 - vertical ** 2))
    if (alignment > 0.94) {
      const mass = f.stages.reduce((m, s) => m + stageMass(s), 0)
      report.suspension = suspension(mass, Math.abs(vertical), alignment)
      remaining = Math.hypot(lateral, report.suspension.residual)
      if (!report.suspension.bottomed && lateral <= 6) return true
    }
    lose('Landing gear', report.suspension?.bottomed ? 'Bottomed out' : 'Side load')
    f.gear = false
    f.gearBroken = true
  }

  const nodes = liveNodes(f)
  delete nodes[nodes.length - 1].separator
  const pod = nodes[0]
  const broadside = Math.abs(alignment) < 0.5
  function detach(m: Side, reason: string) {
    if (m.engine != null) lose(parts.engine[m.engine].name, reason, m.copies)
    lose(partOf(m).name, reason, m.copies)
    const separator = separatorOf(m)
    if (separator) lose(separator.name, 'Detached', m.copies)
  }
  // Exposed fittings and parallel engines take the initial hit together.
  for (const n of nodes) {
    n.sides = n.sides.filter((m) => {
      const exposed = broadside || (n === pod ? alignment < 0 : radial(m))
      const contact = m.engine == null ? partOf(m) : parts.engine[m.engine]
      if (!exposed || remaining <= contact.impact) return true
      detach(m, 'Crushed')
      return false
    })
    if (!n.sides.some(radial))
      n.sides = n.sides.filter((m) => {
        if (m.onRadial) detach(m, 'Detached')
        return !m.onRadial
      })
  }
  // Each failed axial contact dissipates part of the kinetic energy. A
  // broadside hit loads the entire exposed length at once.
  function crush(p: { name: string; impact: number }) {
    lose(p.name)
    if (!broadside) remaining = Math.sqrt(Math.max(0, remaining ** 2 - 0.65 * p.impact ** 2))
  }
  if (alignment >= -0.5) {
    // A broadside tank rupture can disconnect an intact engine below it.
    const fracture = broadside ? nodes.findIndex((n) => remaining > partOf(n).impact) : -1
    while (nodes.length > 1) {
      const n = nodes[nodes.length - 1]
      if (remaining > partOf(n).impact) crush(partOf(n))
      else if (fracture >= 0 && nodes.length - 1 > fracture) lose(partOf(n).name, 'Detached')
      else break
      for (const m of n.sides) detach(m, 'Detached')
      nodes.pop()
      const above = nodes[nodes.length - 1]
      const joint = separatorOf(above)
      if (joint) {
        if (remaining > joint.impact) crush(joint)
        else lose(joint.name, 'Detached')
      }
      delete above.separator
    }
  }
  if ((nodes.length === 1 || alignment < 0.5) && remaining > partOf(pod).impact) {
    lose(partOf(pod).name)
    f.end = gearContact ? 'Landing gear failure' : 'Impact'
    return false
  }
  if (report.damage.length) {
    rebuild(f, nodes)
    bindStructure(f)
  }
  return true
}

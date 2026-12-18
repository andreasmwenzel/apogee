import { required } from '../../../src/required.ts'
import type { Pose } from '../../../src/flight/landing.ts'
import type { Assembly, Section } from './sections.ts'

export interface Push {
  piece: Section
  x: number
  y: number
  moment: number // angular impulse about the assembly mass center
}

// Assumed duration of a single hard strike, independent of solver rate.
// Equivalent mean loads, not measured peaks. Trial mounts yield over 20 mm.
export const pulse = 0.012
const travel = 0.02

function rating(a: Section, b: Section) {
  const force = Math.min(a.part.dry * a.part.impact, b.part.dry * b.part.impact) / pulse
  return { force, work: (force * travel) / 2 }
}

// Balance the momentum of each prefix of the stack. Subtract the external
// impulses on that prefix, then shift the residual couple to the joint.
export function jointLoads(body: Assembly, before: Pose, pushes: Push[]) {
  const loads = []
  const ds = body.spin - before.spin
  let x = 0,
    y = 0,
    moment = 0
  const c = Math.cos(body.angle),
    s = Math.sin(body.angle)
  for (let i = 0; i < body.pieces.length - 1; i++) {
    const lower = body.pieces[i],
      upper = body.pieces[i + 1]
    const dx = lower.mass * (body.vx - before.vx - ds * lower.h * c)
    const dy = lower.mass * (body.vy - before.vy - ds * lower.h * s)
    x += dx
    y += dy
    moment += lower.inertia * ds - lower.h * (dx * c + dy * s)
    for (const push of pushes)
      if (push.piece === lower) {
        x -= push.x
        y -= push.y
        moment -= push.moment
      }
    const h = lower.h + lower.size / 2
    const axial = y * c - x * s,
      shear = x * c + y * s,
      bend = moment + h * shear
    const { force, work } = rating(lower, upper)
    const radius = Math.min(lower.part.diameter, upper.part.diameter) / 2
    const components = [Math.abs(axial), 1.4 * Math.abs(shear), Math.abs(bend) / radius]
    const mode = ['Axial', 'Shear', 'Bending'][components.indexOf(Math.max(...components))]
    const ratio = Math.hypot(...components) / (force * pulse)
    loads.push({
      lower,
      upper,
      h,
      axial: Math.abs(axial),
      shear: Math.abs(shear),
      bend: Math.abs(bend),
      ratio,
      mode,
      work,
      force,
    })
  }
  return loads
}

// Only connected bodies can share dissipation. Kinetic loss is already
// paid by the contact solver. Allocate it once, strongest overload first.
export function budgets(bodies: Assembly[], before: Pose[], pairs: [Assembly, Assembly][]) {
  const groups = new Map(bodies.map((b) => [b, new Set([b])]))
  for (const [a, b] of pairs) {
    const group = required(groups.get(a))
    for (const member of required(groups.get(b))) {
      group.add(member)
      groups.set(member, group)
    }
  }
  const accounts = new Map<Set<Assembly>, { remaining: number }>()
  return bodies.map((b, i) => {
    const group = required(groups.get(b))
    const account = accounts.get(group) ?? { remaining: 0 }
    const p = before[i]
    account.remaining +=
      (b.mass * ((p.vx - b.vx) * (p.vx + b.vx) + (p.vy - b.vy) * (p.vy + b.vy)) +
        b.inertia * (p.spin - b.spin) * (p.spin + b.spin)) /
      2
    accounts.set(group, account)
    return account
  })
}

import { impactDefaults } from './impact-settings.ts'
export const restitution = impactDefaults.restitution

// Positive speed closes the gap. A fixed surface contributes no inverse mass.
export function normalImpulse(closing: number, inverseMass: number, restitution: number) {
  return (Math.max(0, closing) * (1 + restitution)) / inverseMass
}

export interface RigidBody {
  x: number
  y: number
  vx: number
  vy: number
  spin: number
  mass: number
  inertia: number
}

// Planar contact. The normal points into a. Both bodies receive their
// impulse at the same world point, including the friction impulse.
export function contactPoint(
  a: RigidBody,
  b: RigidBody | undefined,
  x: number,
  y: number,
  nx: number,
  ny: number,
) {
  const ax = x - a.x,
    ay = y - a.y,
    bx = b ? x - b.x : 0,
    by = b ? y - b.y : 0
  function axis(dx: number, dy: number) {
    const ra = ax * dy - ay * dx,
      rb = bx * dy - by * dx
    const inverse = 1 / a.mass + (ra * ra) / a.inertia + (b ? 1 / b.mass + (rb * rb) / b.inertia : 0)
    function speed() {
      return (a.vx - (b?.vx ?? 0)) * dx + (a.vy - (b?.vy ?? 0)) * dy + a.spin * ra - (b?.spin ?? 0) * rb
    }
    function push(j: number) {
      a.vx += (dx * j) / a.mass
      a.vy += (dy * j) / a.mass
      a.spin += (ra * j) / a.inertia
      if (b) {
        b.vx -= (dx * j) / b.mass
        b.vy -= (dy * j) / b.mass
        b.spin -= (rb * j) / b.inertia
      }
    }
    return { inverse, speed, push }
  }
  const normal = axis(nx, ny),
    tangent = axis(-ny, nx)
  const closing = Math.max(0, -normal.speed())
  let load = 0,
    drag = 0
  // Accumulate across solver iterations so a second supporting foot can
  // unload the first. Softness regularizes the spring at small time steps.
  function solve(target: number, friction: number, softness = 0) {
    const next = normalImpulse(target - normal.speed() + load * normal.inverse, normal.inverse + softness, 0)
    const change = Math.abs(next - load) * normal.inverse
    normal.push(next - load)
    load = next
    const limit = load * friction
    const stick = Math.min(limit, Math.max(-limit, drag - tangent.speed() / tangent.inverse))
    tangent.push(stick - drag)
    const slip = Math.abs(stick - drag) * tangent.inverse
    drag = stick
    return Math.max(change, slip)
  }
  return {
    closing,
    effectiveMass: 1 / normal.inverse,
    solve,
    impulse: () => load,
    frictionImpulse: () => drag,
    speed: normal.speed,
  }
}

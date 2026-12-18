import { contactPoint, restitution, type RigidBody } from './impulse.ts'

// Provisional shear rating per foot. A 12 t reference lander loads a
// single brace to its limit at seven gravities of lateral acceleration.
export const shearLimit = 12000 * 7 * 9.80665
export const stroke = 0.65
export const legRadius = 2.32
export const contactStep = 1 / 240
export const friction = { Pad: 0.8, Ice: 0.035, Rock: 1.1 }
export function gearFrequency(mass: number) {
  return 10 * Math.min(1, Math.sqrt(12000 / mass))
}

export interface Pose extends RigidBody {
  angle: number
}
export interface Plane {
  nx: number
  ny: number
  grip: number
}
export interface Stance {
  // From mass center down to the uncompressed foot line.
  height: number
  halfWidth: number
  offset: number
}
export function point(body: Pose, u: number, v: number) {
  const c = Math.cos(body.angle),
    s = Math.sin(body.angle)
  return { x: body.x + u * c - v * s, y: body.y + v * c + u * s }
}
export function feet(body: Pose, stance: Stance) {
  return [-1, 1].map((side) => ({
    ...point(body, side * stance.halfWidth - stance.offset, -stance.height),
    side: side < 0 ? 'Left' : 'Right',
  }))
}

export function drift(body: Pose, gravity: number, dt: number) {
  body.x += body.vx * dt
  body.y += body.vy * dt
  body.angle += body.spin * dt
  body.vy -= gravity * dt
}

// Solve simultaneous supports together. An early exit after a fixed few
// passes can leave a perfectly symmetric landing spinning.
export function converge(constraints: (() => number)[]) {
  for (let i = 0; i < 96; i++) {
    let change = 0
    for (const solve of constraints) change = Math.max(change, solve())
    if (change < 1e-10) break
  }
}

export function legReadings() {
  return { left: 0, right: 0, first: '', peak: 0, shear: 0, absorbed: 0, residual: 0, rest: 0, travel: 0 }
}
export type Readings = ReturnType<typeof legReadings>

// Positive depth compresses the leg along the local normal. Two parallel
// struts share the full spring and damper. Implicit damping remains stable
// even when a light stack lands with just one foot in contact.
function support(body: Pose, stance: Stance, plane: Plane, dt: number, readings: Readings, bounce: number) {
  const { nx, ny, grip } = plane
  const omega = gearFrequency(body.mass)
  const k = (body.mass * omega ** 2) / 2,
    damping = body.mass * omega
  const gamma = 1 / (dt * (damping + dt * k))
  const contacts = []
  for (const foot of feet(body, stance)) {
    const depth = -foot.x * nx - foot.y * ny
    if (depth < 0) continue
    const x = foot.x + depth * nx,
      y = foot.y + depth * ny
    const c = contactPoint(body, undefined, x, y, nx, ny)
    const key = foot.side === 'Left' ? 'left' : 'right'
    readings[key] = Math.max(readings[key], Math.min(stroke, depth))
    const bottom = depth >= stroke
    if (bottom) readings.residual = Math.max(c.closing, readings.residual)
    const target = bottom ? bounce * c.closing : (depth * k) / (damping + dt * k)
    contacts.push({
      x,
      y,
      depth,
      side: foot.side,
      contact: c,
      solve: () => c.solve(target, grip, bottom ? 0 : gamma),
    })
  }
  if (!readings.first && contacts.length) readings.first = contacts.length === 2 ? 'Both' : contacts[0].side
  converge(contacts.map((c) => c.solve))
  // Coplanar friction constraints are redundant. The iteration can assign
  // equal and opposite impulses in a vertical drop. Distribute the net
  // tangential load in proportion to the normal reactions at each foot.
  const total = contacts.reduce((sum, p) => sum + p.contact.impulse(), 0)
  const lateral = Math.abs(contacts.reduce((sum, p) => sum + p.contact.frictionImpulse(), 0))
  for (const { contact: c, depth } of contacts) {
    if (depth >= stroke) continue
    readings.peak = Math.max(readings.peak, c.impulse() / dt)
    if (total > 0) readings.shear = Math.max(readings.shear, (lateral * (c.impulse() / total)) / dt)
    // Work in the dashpot only. Spring storage and skidding are separate.
    readings.absorbed += dt * damping * c.speed() ** 2
  }
  readings.travel = body.x
  const still = contacts.length === 2 && Math.hypot(body.vx, body.vy, body.spin * stance.height) < 0.01
  readings.rest = still ? readings.rest + dt : 0
  return contacts
}

function outcome(body: Pose, plane: Plane, readings: Readings) {
  if (Math.max(readings.left, readings.right) >= stroke) return 'Bottomed out'
  if (readings.shear > shearLimit) return 'Side load'
  // When the axis crosses the tangent the flank is striking the surface.
  if (Math.cos(body.angle) * plane.ny - Math.sin(body.angle) * plane.nx <= 0) return 'Tipped'
  if (readings.rest >= 0.15) return 'Settled'
}

// Shared by the flight adapter and chamber. Advance the unconstrained
// motion exactly once before solving the two unilateral foot constraints.
export function advanceGear(
  body: Pose,
  stance: Stance,
  plane: Plane,
  gravity: number,
  dt: number,
  legs: Readings,
  bounce = restitution,
) {
  const vx = body.vx,
    vy = body.vy
  drift(body, gravity, dt)
  const contacts = support(body, stance, plane, dt, legs, bounce)
  const acceleration = Math.hypot(body.vx - vx, body.vy - vy + dt * gravity) / dt
  return { contacts, acceleration, result: outcome(body, plane, legs) }
}

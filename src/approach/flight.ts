import type { CaptureResult, Job } from '../campaign/types.ts'
// Port coordinates are metres in the station frame. The camera faces -Z.
export const ports = [
  {
    name: 'A1 • Sunward',
    x: -4,
    y: -1.6,
    range: 24,
    speed: 2.5,
    limit: 1.5,
    radius: 0.8,
    arm: 0,
    rate: 0,
    fuel: 32,
    roll: 0.22,
  },
  {
    name: 'B2 • Carousel',
    x: 4.8,
    y: -2.8,
    range: 34,
    speed: 2.65,
    limit: 1,
    radius: 0.65,
    arm: 1.7,
    rate: 0.17,
    fuel: 78,
    roll: -0.28,
  },
  {
    name: 'C3 • Eclipse',
    x: -3.2,
    y: 4.5,
    range: 42,
    speed: 3.1,
    limit: 0.7,
    radius: 0.52,
    arm: 2.4,
    rate: -0.215,
    fuel: 94,
    roll: -0.54,
  },
]

export function approach(level: number, reserve = 0, job: Partial<Job> = {}) {
  const port = { ...ports[level] }
  port.x += (job.shift || 0) * 2.6
  port.y += (job.rate || 0) * 2
  port.rate *= 1 + (job.rate || 0) * 0.32
  port.fuel *= 1 + (job.trim || 0) - (job.mass || 0) / 12000
  return {
    port,
    x: port.x,
    y: port.y,
    vx: 0,
    vy: 0,
    range: port.range,
    speed: port.speed,
    fuel: port.fuel * (1 + 0.2 * reserve),
    capacity: port.fuel * (1 + 0.2 * reserve),
    t: 0,
  }
}

export type Approach = ReturnType<typeof approach>
export type Alignment = ReturnType<typeof alignment>
export interface Axes {
  x: number
  y: number
  z: number
}

export function alignment(f: Approach) {
  const { arm, rate } = f.port
  const a = f.t * rate
  const px = arm * (Math.cos(a) - 1),
    py = arm * Math.sin(a)
  const dx = px - f.x,
    dy = py - f.y
  const drift = Math.hypot(f.vx + py * rate, f.vy - (px + arm) * rate)
  const error = Math.hypot(dx, dy)
  const brake = (f.speed ** 2 - f.port.limit ** 2) / 5
  return {
    px,
    py,
    dx,
    dy,
    drift,
    error,
    brake,
    centered: error <= f.port.radius,
    stable: drift <= 1.05,
    safe: f.speed <= f.port.limit + 1e-6,
  }
}

// Lateral RCS commands target a translation rate and counterfire to arrest
// drift on release. Axial speed persists until the pilot fires the brake.
export function advance(f: Approach, axes: Axes, dt: number) {
  const change = (v: number, max: number) => Math.max(-max, Math.min(max, v))
  const limit = Math.min(2.6, 0.65 + f.range * 0.16)
  const dx = change(axes.x * limit - f.vx, dt * 4.5)
  const dy = change(axes.y * limit - f.vy, dt * 4.5)
  // Fine vernier pulses around the capture limit let a pilot trim the
  // closing rate while holding the brake button on a touch screen.
  const vernier = f.speed <= f.port.limit && f.speed >= f.port.limit * 0.62
  const dz =
    axes.z > 0
      ? Math.min(5 - f.speed, dt * 2.5)
      : axes.z < 0
        ? -Math.min(f.speed, dt * (vernier ? 0.33 : 2.5))
        : 0
  const cost = Math.hypot(dx, dy, dz)
  const burn = cost ? Math.min(f.fuel / cost, 1) : 0
  f.fuel = Math.max(0, f.fuel - cost * burn)
  f.vx += dx * burn
  f.vy += dy * burn
  f.speed += dz * burn
  f.t += dt
  f.range = Math.max(0, f.range - f.speed * dt)
  f.x += f.vx * dt
  f.y += f.vy * dt
  const a = alignment(f)
  if (f.range === 0) {
    if (!a.centered)
      return end(
        f,
        a,
        'Missed the collar',
        'Bring the amber diamond inside the white sight. Let go of the arrows to stop drifting.',
      )
    if (!a.safe)
      return end(f, a, 'Hard contact', 'Brake earlier with X. Release when closing speed turns green.')
    if (!a.stable)
      return end(
        f,
        a,
        'Shear limit exceeded',
        'Release lateral thrust before contact. Keep sideways drift below 1.05 m/s.',
      )
    return end(f, a)
  }
  if (a.error > 16)
    return end(
      f,
      a,
      'Outside approach corridor',
      'Fire toward the diamond. The arrows at the edge point back to the port.',
    )
  if (!f.fuel && f.speed < 0.05)
    return end(f, a, 'RCS depleted', 'Coast between corrections to leave fuel for final approach.')
  if (f.t >= 100)
    return end(f, a, 'Transfer window closed', 'Press Space to close the gap. Release it to coast.')
}

function end(f: Approach, a: Alignment, headline?: string, detail?: string): CaptureResult {
  const success = !headline
  const precision = 1 - a.error / f.port.radius
  const reserve = f.fuel / f.capacity
  const pace = Math.min(1, f.port.range / 2.6 / f.t)
  const score = success ? Math.round(45 + 25 * precision + 15 * Math.min(1, reserve * 1.42) + 15 * pace) : 0
  return {
    success,
    score,
    duration: f.t,
    offset: a.error,
    headline: headline || 'Hard capture',
    detail: detail || 'Meridian confirms a pressure seal. The crew can open the hatch.',
    stats: [
      ['Offset', a.error.toFixed(2) + ' m'],
      ['Closing speed', f.speed.toFixed(2) + ' m/s'],
      ['RCS left', Math.round(100 * reserve) + '%'],
      ['Time', f.t.toFixed(1) + ' s'],
    ],
  }
}

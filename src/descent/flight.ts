import type { LandingResult, Job } from '../campaign/types.ts'
const sites = [
  {
    name: 'Selene',
    zone: 'Mare Vale',
    x: -28,
    vx: 1,
    y: 76,
    vy: -1,
    g: 1.62,
    fuel: 44,
    radius: 6,
    sink: 3,
    drift: 2,
    trim: 3,
  },
  {
    name: 'Ember',
    zone: 'Cinder Rift',
    x: 28,
    vx: 1.8,
    y: 86,
    vy: -3,
    g: 2.1,
    fuel: 40,
    radius: 4.5,
    sink: 2.5,
    drift: 1.6,
    trim: 2,
  },
  {
    name: 'Frost',
    zone: 'Polaris Icefield',
    x: -40,
    vx: 4,
    y: 88,
    vy: -5,
    g: 1.35,
    fuel: 32,
    radius: 3.5,
    sink: 2,
    drift: 1.2,
    trim: 1.25,
  },
]
type Site = (typeof sites)[number]
export interface Descent extends Site {
  level: number
  site: Site
  time: number
  burn: number
  jet: number
  lean: number
  phase: 'ready' | 'flying' | 'landed' | 'lost' | 'paused'
  vent?: number
  result?: LandingResult
}
export function approach(level: number, reserve = 0, job: Partial<Job> = {}): Descent {
  const site = { ...sites[level], fuel: sites[level].fuel * (1 + reserve * 0.15) }
  site.x += (job.shift || 0) * 6
  site.vx += (job.rate || 0) * 0.95
  site.fuel *= 1 + (job.trim || 0) - (job.mass || 0) / 18000
  return { ...site, level, site, time: 0, burn: 0, jet: 0, lean: 0, phase: 'ready' }
}
const engine = 7
const idle = 1.6
export function impactTime(f: Descent) {
  return (f.vy + Math.sqrt(f.vy ** 2 + 2 * f.g * f.y)) / f.g
}
export function projectedX(f: Descent, time: number) {
  const trim = f.fuel > 0 ? f.trim : 0
  const t = trim ? Math.min(time, Math.abs(f.vx) / trim) : time
  return f.x + t * (f.vx - (Math.sign(f.vx) * trim * t) / 2)
}
// Solve for the last instant at which full thrust still reaches the pad at the limiter speed.
export function ignition(f: Descent) {
  const max = Math.sqrt(((2 * f.g * f.y + f.vy ** 2) * (engine - f.g) + f.g * idle ** 2) / engine)
  return (max + f.vy) / f.g
}
export function advance(f: Descent, steer: number, brake: boolean, dt: number) {
  if (f.phase !== 'flying') return
  f.time += dt
  const ax = steer
    ? Math.sign(steer) * Math.max(0, Math.min(3.6, (5.6 - Math.sign(steer) * f.vx) / dt))
    : -Math.sign(f.vx) * Math.min(f.trim, Math.abs(f.vx) / dt)
  // Sink-rate limiter keeps a long press from reversing the descent.
  const up = brake ? Math.max(0, Math.min(engine, f.g + (-idle - f.vy) / dt)) : 0
  const demand = dt * (up + Math.abs(ax) * 0.32)
  const power = demand > f.fuel ? f.fuel / demand : 1
  f.fuel = Math.max(0, f.fuel - demand)
  f.jet = power * ax
  f.burn = (power * up) / engine
  f.lean += (-0.055 * f.jet - f.lean) * (1 - Math.exp(-dt * 5))
  const ay = up * power - f.g
  // Ember has a canted main engine. Frost has a short lateral ice plume at 12 m.
  if (f.level === 2 && f.y < 12 && !f.vent) f.vent = f.time
  const plume = f.vent && f.time - f.vent < 0.45 ? 6.8 : 0
  const lateral = f.jet + (f.level === 1 ? up * power * 0.42 : plume)
  f.x += (f.vx + (lateral * dt) / 2) * dt
  f.y += (f.vy + (ay * dt) / 2) * dt
  f.vx += lateral * dt
  f.vy += ay * dt
  if (f.y > 0) return
  f.y = 0
  f.jet = f.burn = 0
  f.result = debrief(f)
  f.phase = f.result.success ? 'landed' : 'lost'
}
function debrief(f: Descent): LandingResult {
  const miss = Math.abs(f.x)
  const drift = Math.abs(f.vx)
  const stats: [string, string][] = [
    ['Offset', miss.toFixed(1) + ' m'],
    ['Descent', (-f.vy).toFixed(1) + ' m/s'],
    ['Drift', drift.toFixed(1) + ' m/s'],
    ['Reserve', Math.round((100 * f.fuel) / f.site.fuel) + '%'],
  ]
  function fail(headline: string, detail: string) {
    return { success: false as const, score: 0, headline, detail, stats }
  }
  if (-f.vy > f.sink)
    return f.fuel === 0
      ? fail('Fuel exhausted', 'Coast until the brake cue. An early burn spends fuel fighting gravity.')
      : fail(
          'Hard impact',
          'Hold the brake when the countdown turns amber. Keep it down through contact below ' +
            f.sink +
            ' m/s.',
        )
  if (miss > f.radius)
    return fail(
      'Off target',
      [
        'Release steering when the dotted arc ends inside the green beacons. The jets will slow your drift.',
        'The canted engine pushes right at full power. Start braking left of center or tap left to compensate.',
        'The ice plume pushes right at 12 m. Hold the brake and steer left until the marker returns to the pad.',
      ][f.level],
    )
  if (drift > f.drift)
    return fail(
      'Gear sheared',
      'Stop sideways motion before touchdown. Countersteer to keep drift below ' + f.drift + ' m/s.',
    )
  const score = Math.round(
    50 +
      20 * (1 - miss / f.radius) +
      12 * (1 - drift / f.drift) +
      8 * (1 - Math.max(0, -f.vy - idle) / (f.sink - idle)) +
      10 * Math.min(1, (4 * f.fuel) / f.site.fuel),
  )
  return {
    success: true as const,
    touchdown: { x: f.x, vy: f.vy, vx: f.vx, remaining: f.fuel / f.site.fuel, time: f.time },
    score,
    headline: 'Touchdown on ' + f.name,
    detail:
      score >= 95
        ? 'Precision landing. The crew is clear to deploy.'
        : 'Landing gear secure. Aim for the center and conserve fuel for a higher score.',
    stats,
  }
}

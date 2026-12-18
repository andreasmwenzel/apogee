import type { Flight, Measurement } from './sim.ts'
import { measure, settle } from './sim.ts'
import { drift, coast } from './kepler.ts'
import { recharge } from './wheels.ts'
import { loads } from './loads.ts'
import { advanceFin } from './structure.ts'
import { coastPumps } from './pump.ts'
import { position } from './orbital-math.ts'

// Physics warp repeats the full 1/60 s integrator step, so a flight follows
// the same path at any of these rates. It works under power and in air.
export const physicsRates = [1, 2, 3, 4]
// On rails no force acts. The ship follows its conic, or turns with the
// ground while landed or docked, and the clock advances in long steps.
export const railsRates = [1, 5, 10, 50, 100, 1000, 10_000, 100_000]
export const maxPhysics = physicsRates.at(-1) ?? 1
export const onRails = (warp: number) => warp > maxPhysics
export type WarpChange = number | 'up' | 'down' | 'physicsUp' | 'physicsDown' | undefined

// Lowest altitude for each rails rate, as a fraction of the world's radius
// above the edge of its atmosphere. Lower orbits pass quickly.
const ceilings: [rate: number, radius: number][] = [
  [100_000, 3],
  [10_000, 1],
  [1000, 0.25],
  [100, 0.1],
  [50, 0],
]
export const railsFloor = (b: Flight['b']) => b.H + 1000

// The fastest rails rate for this ship. A missing flight is the launch
// site, where the whole system can turn at any rate.
export function railsLimit(
  f: Flight | null | undefined,
  m = f && !f.landed && !f.docked ? measure(f) : null,
) {
  if (!f) return railsRates.at(-1) ?? 1
  if (f.eva) return 1
  if (f.landed || f.docked || !m) return railsRates.at(-1) ?? 1
  const above = m.alt - railsFloor(f.b)
  if (above <= 0) return 1
  return ceilings.find(([, radius]) => above >= radius * f.b.R)?.[0] ?? 1
}

// Rates other than 1× from the lists. Guidance may pick a rate between steps.
export function nextWarp(current: number, change: WarpChange, rails: number, physics: boolean) {
  const rates = railsRates.filter((rate) => rate <= rails)
  const powered = physics ? physicsRates : [1]
  if (change === 1 || (typeof change === 'number' && !rates.includes(change) && !powered.includes(change)))
    return 1
  if (typeof change === 'number') return change
  if (change === 'physicsUp')
    return onRails(current) ? current : (powered.find((rate) => rate > current) ?? current)
  if (change === 'physicsDown')
    return onRails(current) ? 1 : (powered.findLast((rate) => rate < current) ?? 1)
  // Up continues in the current mode. From real time it prefers rails.
  const list = current > 1 && !onRails(current) ? powered : rates.length > 1 ? rates : powered
  if (change === 'up') return list.find((rate) => rate > current) ?? current
  if (change === 'down') return list.findLast((rate) => rate < current) ?? 1
  const i = list.indexOf(current)
  return list[(i + 1) % list.length] ?? 1
}

// Longest step that cannot reach the atmosphere, leave this sphere of
// influence or enter a moon's. Speed along the path never exceeds the speed
// at its lowest reachable radius.
export function horizon(f: Flight, m: Measurement) {
  const b = f.b,
    floor = b.R + railsFloor(b),
    low = Math.max(m.pe + b.R, floor),
    speed = Math.sqrt(m.v * m.v + 2 * b.mu * Math.max(0, 1 / low - 1 / m.r))
  let limit = Infinity
  if (m.pe + b.R < floor) limit = Math.min(limit, (m.r - floor) / speed)
  const reach = Number.isFinite(m.ap) ? m.ap + b.R : Infinity
  if (b.soi && reach > b.soi) limit = Math.min(limit, (b.soi - m.r) / speed)
  for (const child of b.children) {
    if (reach < child.D - child.soi) continue
    const p = position(child, f.t)
    const gap = Math.hypot(f.x - p.x, f.y - p.y, f.z) - child.soi
    limit = Math.min(limit, gap / (speed + Math.abs(child.rate) * child.D))
  }
  return Math.max(0, limit)
}

// Shortest step the rails integrator takes. Closer to a boundary the
// ordinary step handles the crossing.
export const railsMinimum = 0.5
const chargingStep = 10

// Advance a coasting ship on rails by at most dt. Returns the time used.
export function railsStep(f: Flight, dt: number, fallback: (dt: number) => void) {
  const m = measure(f)
  const safe = horizon(f, m)
  if (safe < railsMinimum) {
    const used = Math.min(dt, railsMinimum)
    fallback(used)
    return used
  }
  // The elliptic form loses accuracy close to escape speed.
  const b = f.b,
    closed =
      Number.isFinite(m.ap) &&
      (!b.soi || m.ap + b.R < b.soi) &&
      (m.ap - m.pe) / (m.ap + m.pe + 2 * b.R) < 0.99
  // A battery fills within minutes. While it charges, keep steps short so
  // sunlight and shadow are sampled as often as in an ordinary coast.
  const used = Math.min(dt, safe, (f.wheelCharge ?? 1) < 1 ? chargingStep : Infinity)
  if (closed) drift(f, m, used)
  else if (!coast(f, m, used)) {
    const short = Math.min(dt, railsMinimum)
    fallback(short)
    return short
  }
  const sunlit = f.irradiance ?? 0
  f.t += used
  Object.assign(f, { thrust: 0, drag: 0, q: 0, gLoad: 0, heatFlux: 0 })
  coastPumps(f.stages, used)
  // Radiate in short pieces, as an ordinary coast would. The first piece
  // samples sunlight at the end of the step.
  f.solarSample = undefined
  const pieces = Math.ceil(used / 5)
  for (let i = 0; i < pieces && !f.end; i++) {
    loads(f, 0, 0, used / pieces)
    for (const fin of Object.values(f.finState ?? {})) advanceFin(fin, 0, 0, 0, f.temperature, used / pieces)
  }
  // Charge with the mean sunlight at both ends of the step.
  const after = f.irradiance
  f.irradiance = (sunlit + (after ?? 0)) / 2
  recharge(f, used)
  f.irradiance = after
  const n = measure(f)
  // A long step can pass the highest or the fastest point of the path.
  f.peak = Math.max(f.peak, n.alt, m.vr > 0 && n.vr <= 0 ? m.ap : 0)
  const low = m.pe + b.R
  f.topSpeed = Math.max(
    f.topSpeed,
    n.v,
    m.vr < 0 && n.vr >= 0 ? Math.sqrt(m.v * m.v + 2 * b.mu * Math.max(0, 1 / low - 1 / m.r)) : 0,
  )
  settle(f, n)
  return used
}

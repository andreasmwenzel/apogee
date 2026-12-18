import type { OrbitalState, Flight } from '../flight/sim.ts'
import type { Traffic } from '../map/sandbox.ts'
import { balance } from '../flight/pipe-flow.ts'
import { required } from '../required.ts'
import { Vector3 } from 'three'
import { canPlan, coast, cost, minBurn, orbitGeometry, period, timeToAngle } from '../flight/maneuvers.ts'
import { transferEllipse, transferSpeed } from '../flight/orbital-math.ts'
import { measure, stableOrbit, tau } from '../flight/sim.ts'

const velocity = (f: OrbitalState) => new Vector3(f.vx, f.vy, f.vz)
const normal = (f: OrbitalState) => new Vector3(f.x, f.y, f.z).cross(velocity(f)).normalize()
function until(f: OrbitalState, direction: Vector3) {
  const { angle, m, T } = required(orbitGeometry(f))
  return timeToAngle(
    f,
    angle + Math.atan2(direction.dot(new Vector3(...T)), direction.dot(new Vector3(m.ux, m.uy, m.uz))),
  )
}
function node(f: OrbitalState, v: Vector3, at: number) {
  const along = velocity(f).normalize(),
    n = normal(f),
    out = along.clone().cross(n)
  const change = v.clone().sub(velocity(f))
  return { at, prograde: change.dot(along), radial: change.dot(out), normal: change.dot(n), armed: false }
}
function safe(f: OrbitalState) {
  const m = measure(f)
  return (
    stableOrbit(f.b, m) &&
    m.pe > Math.max(350, f.b.H) &&
    f.b.children.every((child) => m.ap + f.b.R < child.D - child.soi)
  )
}
export function separation(f: OrbitalState, target: OrbitalState) {
  return {
    range: Math.hypot(f.x - target.x, f.y - target.y, f.z - target.z),
    speed: velocity(f).distanceTo(velocity(target)),
  }
}

// Meet at the line shared by the orbital planes. A half ellipse changes
// radius, then a whole number of phasing laps brings the two craft together.
export function rendezvousPlans(f: Flight, target: OrbitalState, separationMetres = 76) {
  if (!canPlan(f) || f.node || target.b !== f.b || !safe(f) || !safe(target)) return []
  const line = normal(f).cross(normal(target))
  const waits = line.length() < 1e-9 ? [5, period(f) / 2] : [until(f, line), until(f, line.negate())]
  const options = []
  for (const wait of waits) {
    const from = coast(f, wait)
    const axis = new Vector3(from.x, from.y, from.z).normalize().negate()
    const crossing = until(target, axis)
    const goal = coast(target, crossing)
    const r = measure(from).r,
      d = measure(goal).r,
      mu = f.b.mu
    const half = transferEllipse(mu, r, d).time
    const departure = new Vector3(...required(orbitGeometry(from)).T).multiplyScalar(transferSpeed(mu, r, d))
    const transfer = { ...from, vx: departure.x, vy: departure.y, vz: departure.z }
    if (!safe(transfer)) continue
    const start = node(from, departure, f.t + wait)
    const far = coast(transfer, half)
    const lap = period(target)
    // Arrive a few vehicle lengths behind the target, on its exact path.
    const gap = Math.min(separationMetres / measure(goal).v, 0.8 / measure(goal).g)
    let first = (crossing + gap - wait - half) % lap
    if (first <= 0) first += lap
    for (let i = 0; i < 8; i++) {
      const dt = first + i * lap
      for (let turns = 1; turns <= 8; turns++) {
        const a = Math.cbrt(mu * (dt / (turns * tau)) ** 2)
        if (a <= d / 2) continue
        const v = new Vector3(...required(orbitGeometry(goal)).T).multiplyScalar(
          Math.sqrt(mu * (2 / d - 1 / a)),
        )
        const drift = { ...far, vx: v.x, vy: v.y, vz: v.z }
        if (!safe(drift)) continue
        const second = node(far, v, half),
          last = node(drift, velocity(goal), dt)
        if ([start, second, last].some((n) => cost(n) < minBurn)) continue
        const dv = cost(start) + cost(second) + cost(last)
        options.push({
          dv,
          eta: wait + half + dt,
          turns,
          node: { ...start, next: { ...second, next: last } },
        })
      }
    }
  }
  if (!options.length) return []
  const cheap = options.sort((a, b) => a.dv - b.dv)[0]
  const fast = options.sort((a, b) => a.eta - b.eta || a.dv - b.dv)[0]
  return cheap === fast ? [cheap] : [cheap, fast]
}

export function canExchange(f: Flight | null | undefined, target: Traffic | undefined) {
  if (!f || !canPlan(f) || f.node || !target || target.mode !== 'coast' || target.b !== f.b) return false
  const { range, speed } = separation(f, target.at(f.t))
  return range <= 100 && speed < 1
}
interface TankStack {
  stages: { fuel: number; full: number }[]
}
export function tankLevels(f: TankStack) {
  return f.stages.reduce((sum, s) => ({ full: sum.full + s.full, fuel: sum.fuel + s.fuel }), {
    full: 0,
    fuel: 0,
  })
}
export function pump(from: TankStack, to: TankStack, kg: number) {
  const tank = tankLevels(to)
  const amount = Math.max(0, Math.min(tankLevels(from).fuel, tank.full - tank.fuel, kg))
  let left = amount
  for (const stage of from.stages) {
    const drained = Math.min(stage.fuel, left)
    stage.fuel -= drained
    balance(stage)
    left -= drained
  }
  left = amount
  for (const stage of to.stages) {
    const added = Math.min(stage.full - stage.fuel, left)
    stage.fuel += added
    balance(stage)
    left -= added
  }
  return amount
}

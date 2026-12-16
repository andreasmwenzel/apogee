import type { Session } from '../src/flight/session.ts'
import { dockedTick } from '../src/flight/docking.ts'
import { stepEva } from '../src/flight/eva.ts'
import { loads } from '../src/flight/loads.ts'
import { canPlan, period } from '../src/flight/maneuvers.ts'
import { clamp, position, tau, wrap } from '../src/flight/orbital-math.ts'
import { engines } from '../src/flight/propulsion.ts'
import { rotateBody } from '../src/flight/rcs.ts'
import { rotateLanded, surfaceMotion } from '../src/flight/rotation.ts'
import { routeDt } from '../src/flight/routes.ts'
import { measure, stableOrbit, type Flight } from '../src/flight/sim.ts'
import { recharge, wheelSystem } from '../src/flight/wheels.ts'
import { required } from '../src/required.ts'

export interface Clock {
  time: number
  rate: number
}

const frame = 1 / 60
// Unix seconds resolve to about 0.24 µs. Treat anything closer as simultaneous.
const tolerance = 1e-6
// Integration steps per call, for one ship and for the whole world.
const shipSteps = 25
const worldSteps = 1000

// Advance every ship to the same instant. The requested rate is a ceiling: a
// coast may jump as far as its next possible event, while a ship that needs
// integration holds the world to a fixed number of steps. clock.rate belongs to
// the host and is never changed here. The effective rate is 60 × the time gained.
export function advance(clock: Clock, sessions: Session[]): void {
  const live = sessions.filter(({ state }) => state.f && !state.f.end)
  const wanted = clock.rate * frame
  const busy = live
    .map((session) => ({ session, clear: clearance(session) }))
    .filter(({ clear }) => clear < wanted)
  const steps = clamp(Math.floor(worldSteps / busy.length), 1, shipSteps)
  let dt = wanted
  for (const { session, clear } of busy) dt = Math.min(dt, Math.max(clear, reach(session, steps)))
  clock.time += dt
  for (const session of live) {
    const { state } = session
    const tick = state.tick
    catchUp(session, clock.time - state.epoch)
    // One call is one host tick, however many integration slices it needed.
    state.tick = tick + 1
    state.warp = clock.rate
  }
}

function catchUp(session: Session, end: number) {
  const { state } = session
  const f = required(state.f)
  while (!f.end && end - f.t > tolerance) {
    const left = end - f.t
    if (f.docked) dockedTick(f, left)
    else if (f.landed) {
      rotateLanded(f, left)
      f.t = end
    } else {
      // Short steps keep the usual attitude dynamics at pilot-friendly rates.
      const clear = left > 0.5 ? clearance(session) : 0
      if (clear >= Math.min(1, left)) coast(f, Math.min(clear, left))
      else integrate(session, left)
    }
  }
  if (f.end) return
  // Cancel rounding so that errors cannot accumulate between ships.
  f.t = end
  // Walking follows the player's real time, as it does in a local flight.
  if (f.landed && f.eva) stepEva(f, state)
}

function handsOff({ state }: Session) {
  return (
    !state.steer &&
    !state.trim &&
    !state.yaw &&
    !state.bank &&
    !state.slide &&
    !state.heave &&
    !state.surge &&
    !state.f?.auto
  )
}

// Longest step the session can integrate here. Leave enough height that the
// ship cannot drop into the low-altitude regime in the middle of that step.
function stepSize(session: Session) {
  const f = required(session.state.f)
  if (f.throttle || f.guidance === 'Approach' || !handsOff(session)) return frame
  if (f.guidance && ['Braking', 'Descent', 'Touchdown'].includes(f.guidance)) return frame
  const dt = f.transfer?.route ? Math.max(frame, routeDt(f, Infinity)) : 0.5
  const m = measure(f)
  return m.alt > f.b.H + 1010 + m.v * dt ? dt : frame
}

// Seconds that a number of steps may cover without falling into thicker air,
// where every remaining second would need many more of them.
function reach(session: Session, steps: number) {
  const f = required(session.state.f)
  const m = measure(f)
  const descent = Math.max(0, m.alt - f.b.H - 1010) / m.v
  return Math.max(steps * frame, Math.min(steps * stepSize(session), descent))
}

function integrate(session: Session, left: number) {
  const dt = stepSize(session)
  const { state } = session
  // The host decides when the world is paused, not one pilot.
  state.pause = false
  if (dt > frame) {
    state.warp = 1e6
    session.tick(Math.min(left, dt))
  } else {
    state.warp = shipSteps
    session.tick(left)
  }
}

// Mission time of the next scheduled action, or -Infinity while a
// controller has to look at the trajectory on every step.
function deadline(f: Flight) {
  if (f.node?.armed) return f.node.at
  switch (f.guidance) {
    case 'Phasing':
      return f.dock?.depart ?? -Infinity
    case 'Intercept':
      return f.dock?.arrival ?? -Infinity
    case 'Lunar escape':
    case 'Homebound':
    case null:
    case undefined:
      break
    default:
      return -Infinity
  }
  const x = f.transfer
  switch (x?.leg) {
    case undefined:
    case 'Escape':
      return Infinity
    case 'Window':
      return x?.depart ?? -Infinity
    case 'Solar':
      return (x?.eta ?? -Infinity) + 86400
    case 'Cruise':
      return (x?.eta ?? -Infinity) + 100
    case 'Capture':
    case 'Insertion':
      return x?.eta ?? -Infinity
    default:
      return -Infinity
  }
}

// Seconds of certain free fall. Every bound is conservative: the ship may
// take longer to reach an atmosphere or sphere of influence, never less.
// Repeated calls close in on the boundary and leave the crossing to the sim.
function clearance(session: Session) {
  const f = required(session.state.f)
  if (f.docked || f.landed) return Infinity
  // An open throttle on a dry stack is still a coast.
  if (!handsOff(session) || f.event || (f.throttle && engines(f.stages).length)) return 0
  if (f.node && !canPlan(f)) return 0
  const { b } = f,
    m = measure(f)
  // Let the sim announce a new orbit before skipping along it.
  if (!!f.orbit !== stableOrbit(b, m)) return 0
  let clear = deadline(f) - f.t - frame
  const floor = b.R + Math.max(b.H + (f.guidance === 'Homebound' ? 8000 : 0), 350)
  if (clear <= 0 || m.r <= floor) return 0
  const rising = m.vr >= 0
  const low = m.pe + b.R,
    high = m.ap + b.R
  const speedAt = (r: number) => Math.sqrt(Math.max(0, m.v ** 2 + 2 * b.mu * (1 / r - 1 / m.r)))
  if (low <= floor) {
    const fall = rising ? 2 * high - m.r - floor : m.r - floor
    clear = Math.min(clear, fall / speedAt(floor))
  }
  const near = Math.max(low, floor),
    top = speedAt(near)
  if (high >= b.soi) {
    clear = Math.min(clear, rising ? (b.soi - m.r) / m.v : (m.r + b.soi - 2 * near) / top)
  }
  const from = rising && high === Infinity ? m.r : near
  for (const child of b.children) {
    if (child.D - child.soi > high * 1.000001 || child.D + child.soi < from * 0.999999) continue
    const p = position(child, f.t)
    const x = f.x - p.x,
      y = f.y - p.y
    const distance = Math.hypot(x, y, f.z),
      gap = distance - child.soi
    if (gap <= 0) return 0
    const opening = (x * (f.vx - p.vx) + y * (f.vy - p.vy) + f.z * f.vz) / distance
    // Both bodies can turn toward each other no harder than gravity allows.
    const pull = b.mu / from ** 2 + child.rate ** 2 * child.D
    const root = Math.sqrt(opening ** 2 + 2 * pull * gap)
    const turning = opening > 0 ? (opening + root) / pull : (2 * gap) / (root - opening)
    clear = Math.min(clear, Math.max(turning, gap / (speedAt(from) + child.rate * child.D)))
  }
  return Math.max(0, clear * 0.999)
}

// Stumpff functions. Use their series near zero to avoid cancellation.
function stumpff(z: number) {
  if (Math.abs(z) < 0.1) {
    let c = 0,
      s = 0
    for (let n = 12; n >= 0; n -= 2) {
      c = (1 - z * c) / ((n + 1) * (n + 2))
      s = (1 - z * s) / ((n + 2) * (n + 3))
    }
    return { c, s }
  }
  const q = Math.sqrt(Math.abs(z))
  return z > 0
    ? { c: (2 * Math.sin(q / 2) ** 2) / z, s: (q - Math.sin(q)) / q ** 3 }
    : { c: (2 * Math.sinh(q / 2) ** 2) / -z, s: (Math.sinh(q) - q) / q ** 3 }
}

// Universal-variable two-body propagation for closed and open orbits alike.
// The planner's coast() and the integrator's drift() cover only ellipses.
function kepler(f: Flight, dt: number) {
  const { mu, R } = f.b,
    r = Math.hypot(f.x, f.y, f.z),
    alpha = 2 / r - (f.vx ** 2 + f.vy ** 2 + f.vz ** 2) / mu
  const root = Math.sqrt(mu)
  if (alpha > 0) dt %= tau / (root * alpha ** 1.5)
  const radial = (f.x * f.vx + f.y * f.vy + f.z * f.vz) / root
  const goal = root * dt
  // The radius is the slope of Kepler's equation here. The path stays above
  // the surface, which makes it monotonic and brackets the root.
  let lo = 0,
    hi = goal / R,
    u = goal * Math.max(alpha, 1 / r)
  for (let i = 0; i < 100; i++) {
    if (!(u >= lo && u <= hi)) u = (lo + hi) / 2
    const z = alpha * u * u,
      { c, s } = stumpff(z)
    const error = radial * u * u * c + (1 - alpha * r) * u ** 3 * s + r * u - goal
    // Overflow far up a hyperbola also means that u is too large.
    if (error < 0) lo = u
    else hi = u
    const slope = u * u * c + radial * u * (1 - z * s) + r * (1 - z * c)
    const next = u - error / slope
    if (Math.abs(next - u) <= 1e-15 * Math.abs(u)) break
    u = next
  }
  const z = alpha * u * u,
    { c, s } = stumpff(z)
  const F = 1 - (u * u * c) / r,
    G = dt - (u ** 3 * s) / root
  const x = F * f.x + G * f.vx,
    y = F * f.y + G * f.vy,
    zed = F * f.z + G * f.vz
  const d = Math.hypot(x, y, zed)
  const dF = (root * u * (z * s - 1)) / (d * r),
    dG = 1 - (u * u * c) / d
  f.vx = dF * f.x + dG * f.vx
  f.vy = dF * f.y + dG * f.vy
  f.vz = dF * f.z + dG * f.vz
  f.x = x
  f.y = y
  f.z = zed
}

// Jump along the conic, then update everything else that a free-fall step
// maintains. A few samples cover heat and charging however long the jump is.
function coast(f: Flight, dt: number) {
  const before = measure(f)
  const { mu, R } = f.b
  const samples = clamp(Math.ceil(dt / 60), 1, 8),
    h = dt / samples
  Object.assign(f, { q: 0, drag: 0, gLoad: 0, thrust: 0 })
  delete f.jets
  for (let i = 0; i < samples && !f.end; i++) {
    kepler(f, h)
    f.t += h
    loads(f, 0, 0, Math.min(h, 60))
    recharge(f, h)
  }
  const m = measure(f)
  f.peak = Math.max(f.peak, m.alt)
  f.topSpeed = Math.max(f.topSpeed, m.v)
  // Count apsides passed inside the jump.
  let lowest = before.vr < 0 && m.vr > 0
  const alpha = 2 / before.r - before.v ** 2 / mu
  if (alpha > 0) {
    const sine = before.r * before.vr * Math.sqrt(alpha / mu)
    const mean = Math.atan2(sine, 1 - before.r * alpha) - sine
    const swept = dt * Math.sqrt(mu * alpha ** 3)
    if (mean + swept >= Math.PI) f.peak = Math.max(f.peak, before.ap)
    lowest = mean + swept >= (mean > 0 ? tau : 0)
  }
  if (lowest) f.topSpeed = Math.max(f.topSpeed, (before.horizontal * before.r) / (before.pe + R))
  if (f.node && !f.node.armed && f.node.at <= f.t) {
    const lap = period(f)
    f.node.at += lap * (1 + Math.floor((f.t - f.node.at) / lap))
  }
  settle(f, dt)
  f.phase = f.guidance ?? (f.chute ? 'Parachute' : f.orbit ? 'In orbit' : m.vr < 0 ? 'Descent' : 'Coasting')
}

// Reaction wheels reach a held direction, or stop the ship, within seconds.
// Without them a tumbling ship keeps its body rates.
function settle(f: Flight, dt: number) {
  const wheels = wheelSystem(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  if (f.wheels === false || !wheels.torque || !(f.wheelCharge ?? 1)) return rotateBody(f, dt)
  const left = Math.exp(-2.3 * dt)
  if (f.hold || f.align) {
    const m = measure(f),
      v = f.gear ? surfaceMotion(f, m) : m
    const level = f.hold === 'up' || f.hold === 'down'
    const back = f.hold === 'retrograde' || f.hold === 'down'
    f.pitch = wrap((level ? 0 : Math.atan2(v.horizontal, v.vr)) + (back ? Math.PI : 0))
    if (!level) f.yaw = Math.atan2(v.vn, v.vt)
    f.rate = f.yawRate = 0
  } else {
    rotateBody(f, (1 - left) / 2.3)
    f.rate *= left
    f.yawRate = (f.yawRate ?? 0) * left
  }
  f.rollRate = (f.rollRate ?? 0) * left
}

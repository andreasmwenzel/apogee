import { advanceStructure, bindStructure, finMoment, type FinState, type FinLoss } from './structure.ts'
import type { Touchdown } from './impact.ts'
import type { Body } from '../world/system.ts'
import type { Design } from '../vehicle/parts.ts'
import type { Walk } from './eva.ts'
import { impact } from './impact.ts'
import { canopyArea } from './parachute.ts'
import { stageHardware } from '../vehicle/staging.ts'
import { parallel, capsuleMass } from '../vehicle/assembly.ts'
import { conicAt, nextCoastEvent, type CoastEvent } from './trajectory.ts'
import { wind, relative, surfaceMotion } from './rotation.ts'
import { terrainAt } from '../world/surface.ts'
import { attitudeTorque, recharge } from './wheels.ts'
import { loads } from './loads.ts'
import { parts, build } from '../vehicle/parts.ts'
import { G0, clamp, rad, tau, wrap, position } from './orbital-math.ts'
import { massProperties, fireRcs, inertialForce, rotateBody } from './rcs.ts'
import { advancePipes, pipeFlow, plumbed } from './pipe-flow.ts'
import { pipeThrust, engines, stage, stageMass, efficiency, availableThrust } from './propulsion.ts'

// Stable entry point for simulation consumers and the relay.
export { planets, system } from '../world/system.ts'
export { stats, stage, spendDeltaV } from './propulsion.ts'
export { G0, clamp, rad, tau, wrap, position }
export { defaults, catalogue, build } from '../vehicle/parts.ts'

// SI units throughout. Orbital angles increase clockwise from the local zenith.
function initialFlight(bodies: Body[], id: number, config: Design, auto: boolean, onFoot: boolean) {
  const b = bodies[id]
  const visited: number[] = [],
    samples: number[] = []
  return {
    b,
    bodies,
    config,
    stages: onFoot ? [] : build(config),
    podMass: onFoot ? 0 : capsuleMass(config),
    ...stageHardware(config),
    chuteDeployed: false,
    origin: id,
    temperature: 285,
    peakHeat: 285,
    heatFlux: 0,
    peakG: 0,
    stress: 0,
    load: 0,
    visited,
    samples,
    t: 0,
    x: 0,
    y: b.R,
    z: 0,
    vz: 0,
    yaw: 0,
    bank: 0,
    vx: -b.wz * b.R,
    vy: 0,
    pitch: 0,
    rate: 0,
    throttle: 1,
    auto,
    q: 0,
    drag: 0,
    gLoad: 0,
    peak: 0,
    topSpeed: 0,
    phase: 'Ascent',
    event: '',
    orbit: false,
  }
}
export interface Transfer {
  leg: string
  target: Body
  route?: boolean
  origin?: number
  eta?: number
  escape?: number
  depart?: number
  arrival?: number
  speed?: number
  correction?: number
  dv?: number
  capture?: number
  duration?: number
}
export interface Maneuver {
  at: number
  prograde: number
  normal: number
  radial: number
  armed?: boolean
  next?: Maneuver
}

// These fields appear as systems engage. Omitted fields stay absent in old saves.
export interface Flight extends ReturnType<typeof initialFlight> {
  meeting?: string
  ascentLog?: {
    count?: number
    fraction?: number
    discarded?: number
    cutAt?: number
    cutAp?: number
    inserting?: boolean
  }
  departure?: { v: number; phase: number; angle: number; t: number }
  ignitionIn?: number
  solarSample?: number
  solarBody?: number
  irradiance?: number
  end?: string
  thrust?: number
  wheelCharge?: number
  yawRate?: number
  rollRate?: number
  wheels?: boolean
  rcs?: boolean
  jets?: Record<string, [number, number, number]>
  chute?: number
  gear?: boolean
  landed?: boolean
  achieved?: boolean
  touchdown?: Touchdown
  gearBroken?: boolean
  hull?: Design
  finState?: Record<string, FinState>
  finLosses?: FinLoss[]
  stageLocked?: boolean
  chuteOffset?: number
  chuteTorn?: boolean
  chuteArmed?: boolean
  survey?: { x: number; z: number; material: string; site: number; score: number }
  transfer?: Transfer | null
  node?: Maneuver

  testFlight?: {
    terraPeak?: number
    number?: number
    earned: string[]
    separations: { fuel: number; full: number; t?: number; name?: string }[]
    previous?: number
  }
  walk?: Walk
  eva?: boolean
  guidance?: string | null
  docked?: boolean
  dock?: { depart?: number; arrival?: number; offset?: { x: number; y: number; z: number; a: number } }
  align?: boolean
  hold?: string | null
  shield?: number
  stationFuel?: number
  findings?: string[]
  fieldAngle?: number
  fieldSamples?: number
  capsule?: boolean
  fieldTrip?: boolean
}
export function start(bodies: Body[], id: number, config: Design, auto = true, onFoot = false): Flight {
  const f = initialFlight(bodies, id, config, auto, onFoot)
  if (!onFoot) bindStructure(f)
  return f
}

// Guidance trials share the live system but must not spend fuel, open canopies
// or record stage separations on the pilot's ship.
export function trialFlight(f: Flight): Flight {
  return {
    ...f,
    testFlight: undefined,
    finState: structuredClone(f.finState),
    finLosses: structuredClone(f.finLosses),
    chutes: structuredClone(f.chutes),
    stages: structuredClone(f.stages),
  }
}

// x/y span the ecliptic. The launch meridian is +y, local east +x and north -z.
export type OrbitalState = Pick<Flight, 'b' | 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>
export type Measurement = ReturnType<typeof measure>
export type Translation = { surge?: number; slide?: number; heave?: number }
export function measure(f: OrbitalState) {
  const { x, y, z, vx, vy, vz, b } = f
  const r = Math.hypot(x, y, z),
    v = Math.hypot(vx, vy, vz),
    alt = r - b.R
  const l = Math.hypot(x, y),
    ex = l ? y / l : 1,
    ey = l ? -x / l : 0
  const ux = x / r,
    uy = y / r,
    uz = z / r,
    nx = -ey * uz,
    ny = ex * uz,
    nz = -l / r
  const vr = ux * vx + uy * vy + uz * vz,
    vt = ex * vx + ey * vy,
    vn = nx * vx + ny * vy + nz * vz
  const horizontal = Math.hypot(vt, vn)
  const p = (r * horizontal) ** 2 / b.mu,
    e = Math.hypot((horizontal ** 2 * r) / b.mu - 1, (horizontal * vr * r) / b.mu)
  const pe = p / (1 + e) - b.R,
    invA = 2 / r - (v * v) / b.mu,
    ap = invA <= 0 ? Infinity : (1 + e) / invA - b.R
  return {
    alt,
    r,
    v,
    vr,
    vt,
    vn,
    horizontal,
    ux,
    uy,
    uz,
    nx,
    ny,
    nz,
    ex,
    ey,
    inclination: Math.acos(clamp((y * vx - x * vy) / (r * horizontal || 1), -1, 1)),
    ap,
    pe,
    p,
    e,
    angle: Math.atan2(x, y),
    circular: Math.sqrt(b.mu / r),
    g: b.mu / r ** 2,
  }
}

// The vehicle's forward axis in the same inertial frame as its orbit.
// Bank rotates around this axis and leaves it unchanged.
export function noseDirection(f: Flight, m = measure(f)) {
  const up = Math.cos(f.pitch),
    east = Math.sin(f.pitch) * Math.cos(f.yaw),
    north = Math.sin(f.pitch) * Math.sin(f.yaw)
  return {
    x: up * m.ux + east * m.ex + north * m.nx,
    y: up * m.uy + east * m.ey + north * m.ny,
    z: up * m.uz + north * m.nz,
  }
}

export const orbitTarget = (body: Pick<Body, 'H'>, config?: Pick<Design, 'target'>) =>
  Math.max(18000, body.H * 1.4) * (config?.target ?? 1)
function pilot(f: Flight, m: Measurement, force: number, mass: number, dt: number) {
  f.yaw = 0
  f.bank = 0
  f.rollRate = f.yawRate = 0
  f.rate = 0
  const target = orbitTarget(f.b, f.config)
  const { alt, vr, vt, circular, pe, ap } = m
  const a = force / mass
  if (pe > Math.max(f.b.H + 500, Math.min(target * 0.86, alt * 0.96)) && (!f.b.soi || ap + f.b.R < f.b.soi)) {
    f.throttle = 0
    f.phase = 'In orbit'
    f.auto = false
    f.align = true
    return
  }
  const turn = (angle: number) => {
    f.pitch += clamp(wrap(angle - f.pitch), -dt * 0.28, dt * 0.28)
  }
  // Cut the climb burn as soon as the ballistic arc reaches the target.
  const inserting = f.phase === 'Coast to apoapsis' || f.phase === 'Circularizing'
  if ((!inserting || ap < target * 0.9) && ap < target && alt < target * 0.98) {
    const climb = clamp((target - alt) / 42, 0, Math.min(740, 140 + alt * 0.065))
    const up = Math.max(0, m.g - (vt * vt) / m.r + (climb - vr) * 0.18)
    // Limit early acceleration on very light vehicles to avoid cutting
    // off in dense air, where drag can erase most of the coast altitude.
    const limit = Math.min(a, 40)
    const side = Math.sqrt(Math.max(0, limit * limit - up * up)) * clamp((alt - 400) / 6000)
    turn(Math.atan2(side, up))
    f.throttle = Math.min(limit, Math.hypot(side, up)) / a
    f.phase = f.pitch < 0.01 ? 'Liftoff' : 'Gravity turn'
    return
  }
  // During a tangential burn the vertical deceleration falls to zero
  // as orbital speed is reached. Integrate g*(1-(v/vc)^2) over that burn.
  const fraction = clamp(vt / circular)
  const remaining = Math.max(0, circular - vt)
  const fall = (m.g * (1 - fraction) * (2 + fraction)) / 3
  const burnTime = remaining / a
  const coast = vr > fall * burnTime * 1.1 + 3 && (f.phase !== 'Circularizing' || remaining < 0.25)
  if (coast) {
    f.phase = 'Coast to apoapsis'
    const deceleration = m.g * (1 - fraction * fraction)
    f.ignitionIn = (vr - fall * burnTime * 1.1 - 3) / Math.max(0.01, deceleration)
    f.throttle = 0
    turn(Math.PI / 2)
    return
  }
  f.phase = 'Circularizing'
  const up = clamp(((fall * burnTime - vr) / Math.max(1, burnTime)) * 1.5, -0.08 * a, 0.85 * a)
  // A lighter stage may accelerate much faster after separation. Stretch
  // the burn to match the time gravity needs to finish the climb.
  const duration = Math.max(1.25, vr / Math.max(0.01, fall * 1.1))
  const side = Math.min(Math.sqrt(a * a - up * up), remaining / duration)
  // Bound the inward tilt even when the remaining burn is very small.
  const correction = Math.max(up, -0.09 * side)
  turn(Math.atan2(side, correction))
  f.throttle = clamp(Math.hypot(correction, side) / a)
}
function changeBody(f: Flight, b: Body, dir: number, t: number) {
  const pos = position(dir === 1 ? f.b : b, t)
  for (const k of ['x', 'y', 'vx', 'vy'] as const) f[k] += dir * pos[k]
  f.b = b
  f.auto = false
  f.orbit = false
  f.event = 'Entered ' + b.name + ' space'
}
function dragCoefficient(mach: number, dot: number) {
  return (
    0.23 + 0.27 * Math.exp(-(((mach - 1.05) / 0.31) ** 2)) + 0.11 * clamp(mach - 1) + 1.15 * (1 - dot * dot)
  )
}
export function step(f: Flight, dt: number, steer = 0, yaw = 0, roll = 0, controls?: Translation) {
  if (f.end) return
  const m = measure(f)
  let { b } = f
  // Respect a delayed booster start while the core is still powering ascent.
  if (f.auto && (f.stages[0].airStart !== false || !f.stages[1]?.fuel)) delete f.stages[0].waiting
  while (f.auto && f.stages[0].fuel <= 0 && f.stages.length > 1) stage(f)
  const routed = plumbed(f.stages)
  const firing = routed ? [] : engines(f.stages)
  const mass = f.stages.reduce((n, s) => n + stageMass(s), 0)
  const rho =
    b.H > 0 && m.alt < b.H
      ? b.rho *
        Math.exp(-Math.max(0, m.alt) / (b.full && b.id === 2 ? 8400 : b.H / 8)) *
        (1 - clamp((m.alt / b.H) * 10 - 9))
      : 0
  const force = availableThrust(f.stages, rho, firing)
  let jets
  delete f.jets
  const flow = relative(f)
  const q = 0.5 * rho * flow.v * flow.v
  const canopy = canopyArea(f, q, dt)
  const hv = surfaceMotion(f, m)
  const along = hv.vt * Math.cos(f.yaw) + hv.vn * Math.sin(f.yaw)
  const alpha = wrap(f.pitch - Math.atan2(along, m.vr))
  // Project the air-relative velocity onto both transverse axes. Pure sideslip
  // can load a fin even when the pitch error is zero.
  const speed = flow.v || 1
  const lateralFlow = (hv.vt * Math.sin(f.yaw) - hv.vn * Math.cos(f.yaw)) / speed
  const pitchFlow = (along * Math.cos(f.pitch) - m.vr * Math.sin(f.pitch)) / speed
  const lateral = parallel(f.stages[0])
  const core = f.stages[lateral ? 1 : 0] ?? {}
  const fins = core.lift ?? (f.stages.length > 1 ? parts.fins[f.config.fins].lift : 0)
  const mach = flow.v / 336
  if (f.auto && force) pilot(f, m, force, mass, dt)
  else {
    f.auto = false
    const center = massProperties(f)
    const arm = Math.max(0, center.length + center.y)
    const gimbal = force * f.throttle * arm * 0.045
    const restoring = Math.sin(alpha) * q * fins * arm * 0.65
    // A blunt pod settles base first, with the canopy pulling at the nose.
    const pull = Math.sin(alpha) * q * ((f.capsule ? 2.8 : 0) + canopy) * Math.max(arm, 1) * 0.4
    const rcs = fireRcs(f, center, dt, rho, steer, yaw, roll, controls)
    if (f.jets) jets = inertialForce(f, m, rcs)
    if (steer || yaw || f.throttle) f.align = false
    const target = f.hold || f.align ? (m.alt < b.H || f.gear ? hv : m) : null
    const offset = q && fins && finMoment(f, f.stages.length - Number(lateral))
    if (offset) {
      const axial = clamp((m.vr * Math.cos(f.pitch) + along * Math.sin(f.pitch)) / speed, -1, 1)
      const pressure = q * 0.65 * dragCoefficient(mach, axial) * axial
      f.rate += ((offset.x - center.x * fins) * pressure * dt) / center.pitch
      f.yawRate = (f.yawRate ?? 0) - ((offset.z - center.z * fins) * pressure * dt) / center.yaw
    }
    const torque = attitudeTorque(f, center, dt, gimbal, steer, yaw, roll, target)
    f.rate = (f.rate ?? 0) + ((torque.pitch + rcs.pitch + pull - restoring) * dt) / center.pitch
    f.yawRate = (f.yawRate ?? 0) + ((torque.yaw + rcs.yaw) * dt) / center.yaw
    f.rollRate = (f.rollRate ?? 0) + ((torque.roll + rcs.roll) * dt) / center.roll
    rotateBody(f, dt)
    f.phase = f.chute
      ? 'Parachute'
      : f.orbit
        ? 'In orbit'
        : m.vr < 0
          ? 'Descent'
          : f.throttle && force
            ? 'Powered flight'
            : 'Coasting'
  }
  let thrust = 0
  if (routed) {
    let remaining = dt
    while (remaining > 0) {
      const flow = pipeFlow(f.stages, f.throttle)
      const duration = Math.min(remaining, flow.limit)
      if (duration <= 0) break
      thrust += (pipeThrust(flow, rho) * duration) / dt
      advancePipes(f.stages, flow, duration)
      remaining -= duration
    }
  } else {
    for (const s of firing) {
      const burn = Math.min(s.fuel, (s.force * f.throttle * dt) / (G0 * s.isp))
      s.fuel -= burn
      thrust += (burn * G0 * s.isp * efficiency(s, rho)) / dt
    }
  }
  // Transonic wave drag, cross-flow drag and lifting surfaces.
  const area = 10 + (lateral ? 4 * (f.stages[0].copies ?? 2) : 0) + (core.extraArea || 0)
  const { x: tx, y: ty, z: tz } = noseDirection(f, m)
  const dx = flow.x / (flow.v || 1),
    dy = flow.y / (flow.v || 1),
    dz = flow.z / (flow.v || 1)
  const dot = clamp(tx * dx + ty * dy + tz * dz, -1, 1)
  const cd = dragCoefficient(mach, dot)
  const bodyDrag = f.capsule ? 6.2 + 2 * (1 - dot * dot) : (area + fins * 0.65) * cd
  const drag = q * (bodyDrag + canopy)
  // Project the vehicle axis onto the plane perpendicular to the airflow.
  const lift = f.capsule ? 0 : q * (1.8 + fins * 5) * 2 * dot,
    bank = Math.cos(f.bank),
    cross = Math.sin(f.bank)
  const ax =
    ((jets?.x ?? 0) +
      thrust * tx -
      drag * dx +
      lift * ((tx - dot * dx) * bank + (dy * tz - dz * ty) * cross)) /
    mass
  const ay =
    ((jets?.y ?? 0) +
      thrust * ty -
      drag * dy +
      lift * ((ty - dot * dy) * bank + (dz * tx - dx * tz) * cross)) /
    mass
  const az =
    ((jets?.z ?? 0) +
      thrust * tz -
      drag * dz +
      lift * ((tz - dot * dz) * bank + (dx * ty - dy * tx) * cross)) /
    mass
  // With no force but gravity the path is an exact conic at any step length.
  // Split the step at a sphere crossing so its timing is exact as well.
  let left = dt
  if (!thrust && !jets && !rho) {
    while (left > 0) {
      const event = nextCoastEvent(f, f.t + dt - left, left, 0)
      const crosses = event.kind === 'escape' || event.kind === 'encounter'
      const part = event.wait
      Object.assign(f, conicAt(f, part))
      left -= part
      if (crosses) enterSphere(f, event, f.t + dt - left)
    }
  } else {
    f.vx += ((ax - m.g * m.ux) * dt) / 2
    f.vy += ((ay - m.g * m.uy) * dt) / 2
    f.vz += ((az - m.g * m.uz) * dt) / 2
    f.x += f.vx * dt
    f.y += f.vy * dt
    f.z += f.vz * dt
    const k = b.mu / Math.hypot(f.x, f.y, f.z) ** 3
    f.vx += ((ax - k * f.x) * dt) / 2
    f.vy += ((ay - k * f.y) * dt) / 2
    f.vz += ((az - k * f.z) * dt) / 2
  }
  f.t += dt
  b = f.b
  f.q = q
  f.drag = drag
  f.gLoad = Math.hypot(ax, ay, az) / G0
  f.thrust = thrust
  loads(f, rho, flow.v, dt, dot)
  advanceStructure(f, pitchFlow, dt, lateralFlow)
  const n = measure(f)
  f.peak = Math.max(f.peak, n.alt)
  f.topSpeed = Math.max(f.topSpeed, n.v)
  recharge(f, dt)
  if (f.end) return
  const ground = terrainAt(b, n, f.t)
  if (n.alt <= ground && n.vr < 0 && ![0, 4].includes(b.id)) {
    if (!impact(f, relative(f).v, n.vr)) {
      f.throttle = f.thrust = 0
      return
    }
    Object.assign(f, {
      x: n.ux * (b.R + ground),
      y: n.uy * (b.R + ground),
      z: n.uz * (b.R + ground),
      vx: 0,
      vy: 0,
      vz: 0,
      landed: true,
      throttle: 0,
      thrust: 0,
      auto: false,
      align: false,
      hold: null,
      pitch: 0,
      rate: 0,
      phase: 'Landed',
      orbit: false,
    })
    const surfaceV = wind(f)
    f.vx = surfaceV.x
    f.vy = surfaceV.y
    f.vz = surfaceV.z
    if (!f.visited.includes(b.id)) f.visited.push(b.id)
    f.event =
      'Touchdown on ' +
      b.name +
      (f.touchdown?.damage?.length ? ' · Lost ' + f.touchdown.damage.map((d) => d.name).join(', ') : '')
    return
  }
  if (n.alt < ground - 0.01) {
    f.end = [0, 4].includes(b.id) ? 'Lost in atmosphere' : 'Impact'
    f.throttle = 0
    return
  }
  if (stableOrbit(b, n)) {
    if (!f.orbit) f.event = 'Orbit achieved around ' + b.name
    f.orbit = true
    f.achieved = true
  } else f.orbit = false
  crossSphere(f, f.t)
}

// Change the body a ship is measured from at a solved crossing.
export function enterSphere(f: Flight, event: CoastEvent, t = f.t) {
  if (event.kind === 'encounter' && event.body) changeBody(f, event.body, -1, t)
  else if (event.kind === 'escape' && f.b.parent != null) changeBody(f, f.bodies[f.b.parent], 1, t)
}

// Powered and atmospheric flight can only notice a crossing after a step. A
// ship that a solved crossing left on the boundary is already on its way
// across, so leave it in the sphere it is moving through.
function crossSphere(f: Flight, t: number) {
  const { b } = f
  const outward = f.x * f.vx + f.y * f.vy + f.z * f.vz > 0
  if (b.parent != null && b.soi && outward && Math.hypot(f.x, f.y, f.z) > b.soi)
    changeBody(f, f.bodies[b.parent], 1, t)
  else
    for (const child of b.children) {
      const pos = position(child, t)
      const x = f.x - pos.x,
        y = f.y - pos.y
      const closing = x * (f.vx - pos.vx) + y * (f.vy - pos.vy) + f.z * f.vz < 0
      if (closing && Math.hypot(x, y, f.z) < child.soi) {
        changeBody(f, child, -1, t)
        break
      }
    }
}

export function stableOrbit(b: Body, m: Measurement) {
  return m.pe > b.H && Number.isFinite(m.ap) && (!b.soi || m.ap < b.soi - b.R)
}

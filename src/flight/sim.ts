import { advanceClock } from './clock.ts'
import type { EntryForecasts } from './entry-forecast.ts'
import type { RailTarget } from './debris-rails.ts'
import type { ImpactSettings } from './impact-settings.ts'
import { advanceReleased, type Released } from './separation.ts'
import { lifetime, type Wreck } from './wreck.ts'
import { aerodynamicLoads } from './aerodynamics.ts'
import {
  advanceStructure,
  bindStructure,
  structure,
  finRoots,
  jointStrength,
  type FinState,
  type FinLoss,
} from './structure.ts'
import type { Touchdown } from './impact.ts'
import type { Body } from '../world/system.ts'
import type { Design } from '../vehicle/parts.ts'
import type { Walk } from './eva.ts'
import { firstContact, rollOut, type Landing } from './touchdown.ts'
import { canopyArea } from './parachute.ts'
import { stageHardware } from '../vehicle/staging.ts'
import { capsuleMass } from '../vehicle/assembly.ts'
import { drift } from './kepler.ts'
import { launchSite } from '../world/ephemeris.ts'
import { wind, surfaceMotion } from './rotation.ts'
import { terrainAt } from '../world/surface.ts'
import { attitudeTorque, recharge } from './wheels.ts'
import { loads } from './loads.ts'
import { build } from '../vehicle/parts.ts'
import { G0, clamp, rad, tau, wrap, position } from './orbital-math.ts'
import { massProperties, fireRcs, inertialForce, rotateBody } from './rcs.ts'
import { advancePipes, pipeFlow, plumbed } from './pipe-flow.ts'
import { pipeThrust, engines, stageMass, efficiency, availableThrust } from './propulsion.ts'

// Stable entry point for simulation consumers and the relay.
export { planets, system } from '../world/system.ts'
export { stats, stage, spendDeltaV } from './propulsion.ts'
export { G0, clamp, rad, tau, wrap, position }
export { defaults, catalogue, build } from '../vehicle/parts.ts'

// SI units throughout. Orbital angles increase clockwise from the local zenith.
function initialFlight(bodies: Body[], id: number, config: Design, onFoot: boolean) {
  const b = bodies[id]
  const pad = launchSite(b, 0)
  const velocity = wind({ b, ...pad })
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
    ...pad,
    vz: velocity.z || 0,
    yaw: 0,
    bank: 0,
    vx: velocity.x,
    vy: velocity.y || 0,
    pitch: 0,
    rate: 0,
    throttle: 1,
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
export interface Maneuver {
  at: number
  prograde: number
  normal: number
  radial: number
  armed?: boolean
  tracking?: boolean
  next?: Maneuver
}

// These fields appear as systems engage. Omitted fields stay absent in old saves.
export interface Flight extends ReturnType<typeof initialFlight> {
  // Rounding remainder of the mission clock. See clock.ts.
  tc?: number
  meeting?: string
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
  impacts?: ImpactSettings
  released?: Released[]
  wreck?: Wreck
  landing?: Landing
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
  node?: Maneuver
  manualBurn?: { x: number; y: number; z: number; at: number; next?: Maneuver }

  testFlight?: {
    terraPeak?: number
    number?: number
    earned: string[]
    separations: { fuel: number; full: number; t?: number; name?: string }[]
    previous?: number
  }
  walk?: Walk
  eva?: boolean
  docked?: boolean
  dock?: { offset?: { x: number; y: number; z: number; a: number } }
  align?: boolean
  hold?: string | null
  shield?: number
  stationFuel?: number
  findings?: string[]
  fieldSamples?: number
  capsule?: boolean
  fieldTrip?: boolean
}
export function start(bodies: Body[], id: number, config: Design, onFoot = false): Flight {
  const f = initialFlight(bodies, id, config, onFoot)
  if (!onFoot) bindStructure(f)
  return f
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
export function noseDirection(f: Pick<Flight, 'pitch' | 'yaw'> & OrbitalState, m = measure(f)) {
  const up = Math.cos(f.pitch),
    east = Math.sin(f.pitch) * Math.cos(f.yaw),
    north = Math.sin(f.pitch) * Math.sin(f.yaw)
  return {
    x: up * m.ux + east * m.ex + north * m.nx,
    y: up * m.uy + east * m.ey + north * m.ny,
    z: up * m.uz + north * m.nz,
  }
}

function changeBody(f: Flight, b: Body, dir: number) {
  const pos = position(dir === 1 ? f.b : b, f.t)
  for (const k of ['x', 'y', 'vx', 'vy'] as const) f[k] += dir * pos[k]
  delete f.released
  f.b = b
  f.orbit = false
  f.event = 'Entered ' + b.name + ' space'
}
// Optional per-run experiments. Never stored on a spacecraft or in a save.
export interface FlightExperiment {
  forecasts?: EntryForecasts
  observers?: readonly RailTarget[]
  noAirForces?: boolean
  noFinResponse?: boolean
  noEntryHeat?: boolean
  noExternalHeat?: boolean
}
export function step(
  f: Flight,
  dt: number,
  steer = 0,
  yaw = 0,
  roll = 0,
  controls?: Translation,
  experiment?: FlightExperiment,
) {
  if (f.released && !f.end) advanceReleased(f, dt, f.t, experiment)
  // Even at minimum strength, local pressure cannot overload a joint
  // below 65 kPa / 2.6. Refine only when the previous sample indicates
  // damaged, loaded roots. A cold launch or a vacuum needs no extra steps.
  const roots = f.finState
  if (
    !f.landed &&
    dt > 1 / 240 &&
    !experiment?.noFinResponse &&
    f.q >= 25000 &&
    roots &&
    finRoots(structure(f), roots).some((root) => root.damage > 0 && jointStrength(root) <= f.q * 2.6)
  ) {
    const steps = Math.ceil(dt * 240)
    for (let i = 0; i < steps && !f.end && !f.landed; i++)
      integrate(f, dt / steps, steer, yaw, roll, controls, experiment)
    return
  }
  integrate(f, dt, steer, yaw, roll, controls, experiment)
}

function integrate(
  f: Flight,
  dt: number,
  steer: number,
  yaw: number,
  roll: number,
  controls?: Translation,
  experiment?: FlightExperiment,
) {
  if (f.end) return
  if (f.wreck && f.t - f.wreck.time > lifetime) delete f.wreck
  if (f.landing) {
    if (
      !f.landing.legs.first ||
      f.landing.body.vy < -0.01 ||
      !f.throttle ||
      availableThrust(f.stages, f.b.rho) * f.throttle * Math.cos(f.pitch) <= f.b.gravity * f.landing.body.mass
    ) {
      f.throttle = 0
      return rollOut(f, f.landing, dt)
    }
    delete f.landing
  }
  const b = f.b,
    m = measure(f)
  const routed = plumbed(f.stages)
  const firing = routed ? [] : engines(f.stages)
  const mass = f.stages.reduce((n, s) => n + stageMass(s), 0)
  const rho =
    b.H > 0 && m.alt < b.H
      ? b.rho * Math.exp(-Math.max(0, m.alt) / (b.H / 8)) * (1 - clamp((m.alt / b.H) * 10 - 9))
      : 0
  const force = availableThrust(f.stages, rho, firing)
  let jets
  delete f.jets
  // Sample the retained craft and air motion once before applying impulses.
  const hv = surfaceMotion(f, m)
  const q = 0.5 * rho * hv.v * hv.v
  const canopy = canopyArea(f, q, dt)
  const along = hv.vt * Math.cos(f.yaw) + hv.vn * Math.sin(f.yaw)
  const alpha = wrap(f.pitch - Math.atan2(along, m.vr))
  // Project the air-relative velocity onto both transverse axes. Pure sideslip
  // can load a fin even when the pitch error is zero.
  const speed = hv.v || 1
  const lateralFlow = (hv.vt * Math.sin(f.yaw) - hv.vn * Math.cos(f.yaw)) / speed
  const pitchFlow = (along * Math.cos(f.pitch) - m.vr * Math.sin(f.pitch)) / speed
  const center = massProperties(f)
  const arm = Math.max(0, center.length + center.y)
  const gimbal = force * f.throttle * arm * 0.045
  const axial = clamp((m.vr * Math.cos(f.pitch) + along * Math.sin(f.pitch)) / speed, -1, 1)
  const aero = experiment?.noAirForces
    ? undefined
    : aerodynamicLoads(f, center, q, speed, pitchFlow, lateralFlow, axial, canopy)
  const surfaces = aero && inertialForce(f, m, aero)
  // Apply moments in body coordinates, including each fin's drag offset.
  // A blunt pod settles base first, with the canopy pulling at the nose.
  const pull = experiment?.noAirForces
    ? 0
    : Math.sin(alpha) * q * ((f.capsule ? 2.8 : 0) + canopy) * Math.max(arm, 1) * 0.4
  const rcs = fireRcs(f, center, dt, rho, steer, yaw, roll, controls)
  if (f.jets) jets = inertialForce(f, m, rcs)
  if (steer || yaw || f.throttle) f.align = false
  const target = f.hold || f.align ? (m.alt < b.H || f.gear ? hv : m) : null
  const torque = attitudeTorque(f, center, dt, gimbal, steer, yaw, roll, target)
  f.rate = (f.rate ?? 0) + ((torque.pitch + rcs.pitch + pull + (aero?.pitch ?? 0)) * dt) / center.pitch
  f.yawRate = (f.yawRate ?? 0) + ((torque.yaw + rcs.yaw + (aero?.yaw ?? 0)) * dt) / center.yaw
  f.rollRate = (f.rollRate ?? 0) + ((torque.roll + rcs.roll + (aero?.roll ?? 0)) * dt) / center.roll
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
  // Burn fuel, then integrate the net impulse on the original mass.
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
  const { x: tx, y: ty, z: tz } = noseDirection(f, m)
  const ax = ((jets?.x ?? 0) + (surfaces?.x ?? 0) + thrust * tx) / mass
  const ay = ((jets?.y ?? 0) + (surfaces?.y ?? 0) + thrust * ty) / mass
  const az = ((jets?.z ?? 0) + (surfaces?.z ?? 0) + thrust * tz) / mass
  // Track the impulse actually delivered, including off-axis thrust and RCS.
  // Gravity, drag and lift change the orbit but do not spend the planned burn.
  if (f.manualBurn) {
    f.manualBurn.x -= ((thrust * tx + (jets?.x ?? 0)) * dt) / mass
    f.manualBurn.y -= ((thrust * ty + (jets?.y ?? 0)) * dt) / mass
    f.manualBurn.z -= ((thrust * tz + (jets?.z ?? 0)) * dt) / mass
  }
  // Switch to exact two-body drift only when no force, terrain or sphere
  // crossing can invalidate the conic. Keep the usual attitude/thermal tick.
  if (
    !thrust &&
    !jets &&
    !rho &&
    m.pe > Math.max(b.H, 350) &&
    Number.isFinite(m.ap) &&
    (!b.soi || m.ap + b.R < b.soi) &&
    b.children.every((child) => m.ap + b.R < child.D - child.soi)
  ) {
    drift(f, m, dt)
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
  // Commit loads and any losses before evaluating ground contact.
  advanceClock(f, dt)
  f.q = q
  f.drag = aero?.drag ?? 0
  f.gLoad = Math.hypot(ax, ay, az) / G0
  f.thrust = thrust
  const contact = !!f.finState && !experiment?.noFinResponse
  const radiation = loads(
    f,
    rho,
    experiment?.noEntryHeat ? 0 : hv.v,
    dt,
    axial,
    contact,
    experiment?.noExternalHeat,
  )
  if (contact) advanceStructure(f, pitchFlow, dt, lateralFlow, aero?.flow, radiation)
  const n = measure(f)
  f.peak = Math.max(f.peak, n.alt)
  f.topSpeed = Math.max(f.topSpeed, n.v)
  recharge(f, dt)
  if (f.end) return
  const ground = terrainAt(b, n, f.t)
  if (n.vr < 0 && ![0, 4].includes(b.id) && firstContact(f, n, ground)) return
  if (n.alt < ground - 0.01) {
    f.end = [0, 4].includes(b.id) ? 'Lost in atmosphere' : 'Impact'
    f.throttle = 0
    return
  }
  settle(f, n)
}

// Update the orbit flag and hand the ship to a new gravity source.
export function settle(f: Flight, n: Measurement) {
  const b = f.b
  if (stableOrbit(b, n)) {
    if (!f.orbit) f.event = 'Orbit achieved around ' + b.name
    f.orbit = true
    f.achieved = true
  } else f.orbit = false
  if (b.parent != null && b.soi && n.r > b.soi) changeBody(f, f.bodies[b.parent], 1)
  else
    for (const child of b.children) {
      const pos = position(child, f.t)
      if (Math.hypot(f.x - pos.x, f.y - pos.y, f.z) < child.soi) {
        changeBody(f, child, -1)
        break
      }
    }
}

export function stableOrbit(b: Body, m: Measurement) {
  return m.pe > b.H && Number.isFinite(m.ap) && (!b.soi || m.ap < b.soi - b.R)
}

import { groundPoint, groundTurn } from '../world/ground.ts'
import { terrainAt } from '../world/surface.ts'
import { seaLevel, valleyFloor } from '../world/terra.ts'
import { massProperties } from './mass.ts'
import { loads } from './loads.ts'
import { recharge } from './wheels.ts'
import { impact } from './impact.ts'
import {
  contactStep,
  drift,
  feet,
  friction,
  legRadius,
  legReadings,
  outcome,
  stroke,
  support,
} from './landing.ts'
import { rotate, surfaceMotion, wind } from './rotation.ts'
import { G0, measure, wrap, type Flight, type Measurement } from './sim.ts'

// Resolve in the vertical plane of motion. Keep the horizontal basis in
// rotating coordinates, so a long skid tracks the ground through a save.
function approach(f: Flight, m: Measurement) {
  const motion = surfaceMotion(f, m)
  const speed = Math.hypot(motion.vt, motion.vn)
  const heading = speed > 0.01 ? Math.atan2(motion.vn, motion.vt) : f.yaw
  const east = Math.cos(heading),
    north = Math.sin(heading)
  const axis = rotate(
    f.b,
    { x: east * m.ex + north * m.nx, y: east * m.ey + north * m.ny, z: north * m.nz },
    -f.t,
  )
  const mass = massProperties(f)
  const turn = heading - f.yaw - f.bank
  const c = Math.cos(turn),
    s = Math.sin(turn)
  const stance = {
    height: mass.length + mass.y,
    offset: mass.x * c - mass.z * s,
    halfWidth: legRadius * Math.SQRT1_2 * (Math.abs(c) + Math.abs(s)),
  }
  const body = {
    x: 0,
    y: 0,
    vx: speed,
    vy: motion.vr,
    angle: -Math.atan2(Math.sin(f.pitch) * Math.cos(heading - f.yaw), Math.cos(f.pitch)),
    spin: -f.rate * c - (f.yawRate ?? 0) * s,
    mass: mass.mass,
    inertia: mass.pitch * c * c + mass.yaw * s * s,
  }
  const grip = [5, 8, 11].includes(f.b.id) ? friction.Ice : friction.Pad
  const state = {
    axis,
    body,
    stance,
    grip,
    legs: legReadings(),
    speed: motion.v,
    vertical: motion.vr,
    time: f.t,
  }
  const { nx, ny } = patch(f, state)
  body.y = Math.max(...feet(body, stance).map((p) => -p.y - (p.x * nx) / ny))
  f.bank = wrap(f.bank + f.yaw - heading)
  f.yaw = heading
  f.yawRate = f.rollRate = 0
  return state
}
export type Landing = ReturnType<typeof approach>

// Sample a footprint-sized tangent. Re-evaluate along the skid, including
// on airless bodies where a shallow grade can outlast the initial bounce.
function patch(f: Flight, state: Landing) {
  const d = rotate(f.b, state.axis, f.t)
  function level(distance: number) {
    const sample = { ...f, x: f.x + distance * d.x, y: f.y + distance * d.y, z: f.z + distance * d.z }
    return terrainAt(f.b, measure(sample), f.t)
  }
  const r = state.stance.halfWidth
  const slope = (level(r) - level(-r)) / (2 * r)
  const ny = 1 / Math.hypot(1, slope)
  return { nx: -slope * ny, ny, grip: state.grip, d }
}

function park(f: Flight, m: Measurement, ground: number) {
  Object.assign(f, {
    x: m.ux * (f.b.R + ground),
    y: m.uy * (f.b.R + ground),
    z: m.uz * (f.b.R + ground),
    landed: true,
    yaw: wrap(f.yaw + groundTurn(f, m)),
    throttle: 0,
    thrust: 0,
    align: false,
    hold: null,
    pitch: f.touchdown?.outcome === 'Tipped' ? f.pitch : 0,
    rate: 0,
    yawRate: 0,
    rollRate: 0,
    phase: 'Landed',
    orbit: false,
  })
  const v = wind(f)
  f.vx = v.x
  f.vy = v.y
  f.vz = v.z
  if (!f.visited.includes(f.b.id)) f.visited.push(f.b.id)
  f.event =
    'Touchdown on ' +
    f.b.name +
    (f.touchdown?.damage?.length ? ' · Lost ' + f.touchdown.damage.map((d) => d.name).join(', ') : '')
}

export function firstContact(f: Flight, m: Measurement, ground: number) {
  const flow = surfaceMotion(f, m)
  f.throttle = f.thrust = 0
  // Keep water, broadside arrivals and destructive high-speed crashes
  // on the immediate hull path. No long skid on the ocean.
  if (f.gear && !f.capsule && Math.cos(f.pitch) > 0.7 && flow.v <= 40) {
    const p = groundPoint(f)
    if (f.b.id !== 2 || valleyFloor(p.x, p.z) >= seaLevel) {
      f.landing = approach(f, m)
      f.phase = 'Touchdown'
      f.orbit = false
      delete f.node
      delete f.manualBurn
      delete f.dock
      delete f.jets
      return
    }
  }
  if (impact(f, flow.v, m.vr)) park(f, m, ground)
}

export function rollOut(f: Flight, state: Landing, dt: number) {
  const { body, legs, stance } = state
  const plane = patch(f, state)
  const speed = Math.hypot(body.vx, body.vy)
  f.q = (f.b.rho * speed ** 2) / 2
  f.drag = 0
  loads(f, f.b.rho, speed, dt)
  recharge(f, dt)
  if (f.end) {
    delete f.landing
    return
  }
  const steps = Math.ceil(dt / contactStep)
  const h = dt / steps
  const x = body.x
  let result: ReturnType<typeof outcome>
  // Local origin moves with the ship between ticks. Within a tick the
  // two feet see exactly the same tangent, even across a terrain seam.
  body.x = 0
  for (let i = 0; i < steps; i++) {
    const vx = body.vx,
      vy = body.vy
    drift(body, f.b.gravity, h)
    support(body, stance, plane, h, legs)
    f.gLoad = Math.hypot(body.vx - vx, body.vy - vy + h * f.b.gravity) / (h * G0)
    f.peakG = Math.max(f.peakG, f.gLoad)
    result = outcome(body, plane, legs)
    if (result) break
  }
  const dx = body.x
  body.y += (dx * plane.nx) / plane.ny
  body.x += x
  legs.travel = body.x
  const moved = rotate(f.b, { x: f.x + plane.d.x * dx, y: f.y + plane.d.y * dx, z: f.z + plane.d.z * dx }, dt)
  Object.assign(f, moved)
  f.t += dt
  const m = measure(f),
    ground = terrainAt(f.b, m, f.t)
  const radius = f.b.R + ground + Math.max(0, body.y - stance.height)
  f.x = m.ux * radius
  f.y = m.uy * radius
  f.z = m.uz * radius
  const v = wind(f),
    dir = rotate(f.b, state.axis, f.t)
  f.vx = v.x + dir.x * body.vx + m.ux * body.vy
  f.vy = v.y + dir.y * body.vx + m.uy * body.vy
  f.vz = v.z + dir.z * body.vx + m.uz * body.vy
  f.pitch = -body.angle
  f.rate = -body.spin
  if (!result) return
  delete f.landing
  const tipped = result === 'Tipped'
  const residual = tipped
    ? Math.hypot(body.vy, body.spin * (massProperties(f).length - stance.height))
    : legs.residual
  const strike = Math.hypot(residual, body.vx)
  const survived = impact(f, strike, -residual, {
    reason: result,
    legs,
    compression: Math.max(legs.left, legs.right) / stroke,
    residual,
    speed: state.speed,
    vertical: state.vertical,
    t: state.time,
  })
  if (survived) park(f, m, ground)
}

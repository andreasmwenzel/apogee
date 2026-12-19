import { advanceClock } from './clock.ts'
import { advanceStructure } from './structure.ts'
import { groundPoint, groundTurn } from '../world/ground.ts'
import { terrainAt } from '../world/surface.ts'
import { seaLevel, valleyFloor } from '../world/terra.ts'
import { massProperties } from './mass.ts'
import { loads } from './loads.ts'
import { recharge } from './wheels.ts'
import { impact } from './impact.ts'
import { contactStep, advanceGear, feet, friction, legRadius, legReadings, stroke } from './landing.ts'
import { rotate, surfaceMotion, wind } from './rotation.ts'
import { G0, measure, wrap, type Flight, type Measurement } from './sim.ts'

// Resolve in the vertical plane of motion. Keep the horizontal basis in
// rotating coordinates, so a long skid tracks the ground through a save.
function approach(
  f: Flight,
  m: Measurement,
  motion: ReturnType<typeof surfaceMotion>,
  speed: number,
  heading: number,
) {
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
  const grip = friction[f.b.surface]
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
  const clearance = m.alt - ground
  if (clearance > 0 && (!f.gear || clearance > 2 * legRadius)) return false
  const flow = surfaceMotion(f, m)
  // Keep water, broadside arrivals and destructive high-speed crashes
  // on the immediate hull path. No long skid on the ocean.
  if (f.gear && !f.capsule && Math.cos(f.pitch) > 0.7 && flow.v <= 40) {
    const p = groundPoint(f)
    const horizontal = Math.hypot(flow.vt, flow.vn)
    const heading = horizontal > 0.01 ? Math.atan2(flow.vn, flow.vt) : f.yaw
    const crossTilt = Math.abs(Math.sin(f.pitch) * Math.sin(heading - f.yaw))
    // A planar model cannot resolve a large out-of-plane tilt.
    if (crossTilt < 0.1 && (f.b.id !== 2 || valleyFloor(p.x, p.z) >= seaLevel)) {
      const state = approach(f, m, flow, horizontal, heading)
      if (clearance > Math.max(0, state.body.y - state.stance.height)) return false
      f.throttle = f.thrust = 0
      f.bank = wrap(f.bank + f.yaw - heading)
      f.yaw = heading
      f.yawRate = f.rollRate = 0
      f.landing = state
      f.phase = 'Touchdown'
      f.align = false
      f.hold = null
      f.orbit = false
      delete f.dock
      delete f.jets
      return true
    }
  }
  if (clearance > 0) return false
  f.throttle = f.thrust = 0
  if (impact(f, flow.v, m.vr)) park(f, m, ground)
  return true
}

export function rollOut(f: Flight, state: Landing, dt: number) {
  const { body, legs, stance } = state
  const plane = patch(f, state)
  const speed = Math.hypot(body.vx, body.vy)
  f.q = (f.b.rho * speed ** 2) / 2
  f.drag = 0
  const oldGround = terrainAt(f.b, measure(f), f.t)
  f.gLoad = 0
  const steps = Math.ceil(dt / contactStep)
  const h = dt / steps
  const x = body.x
  let result: ReturnType<typeof advanceGear>['result']
  // Local origin moves with the ship between ticks. Within a tick the
  // two feet see exactly the same tangent, even across a terrain seam.
  body.x = 0
  for (let i = 0; i < steps; i++) {
    const contact = advanceGear(body, stance, plane, f.b.gravity, h, legs, f.impacts?.restitution)
    f.gLoad = Math.max(f.gLoad, contact.acceleration / G0)
    result = contact.result
    if (result) break
  }
  const dx = body.x
  body.x += x
  legs.travel = body.x
  const moved = rotate(f.b, { x: f.x + plane.d.x * dx, y: f.y + plane.d.y * dx, z: f.z + plane.d.z * dx }, dt)
  Object.assign(f, moved)
  advanceClock(f, dt)
  const m = measure(f),
    ground = terrainAt(f.b, m, f.t)
  body.y += oldGround - ground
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
  const radiation = loads(f, f.b.rho, speed, dt, -1, !!f.finState)
  if (f.finState)
    advanceStructure(
      f,
      (body.vx * Math.cos(f.pitch) - body.vy * Math.sin(f.pitch)) / (speed || 1),
      dt,
      0,
      undefined,
      radiation,
    )
  recharge(f, dt)
  if (f.end) {
    delete f.landing
    return
  }
  if (!result) return
  delete f.landing
  const tipped = result === 'Tipped'
  const residual = tipped
    ? Math.hypot(body.vy, body.spin * (massProperties(f).length - stance.height))
    : result === 'Side load'
      ? Math.abs(body.vy)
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

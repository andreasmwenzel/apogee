import type { Body } from '../world/system.ts'
import type { Flight } from './sim.ts'
import { required } from '../required.ts'
import { clamp, G0 } from './orbital-math.ts'
import { fixedPosition } from './rotation.ts'
import { localElevation } from '../world/surface.ts'
import { crewed } from '../vehicle/parts.ts'
import { padVehicle, portOffset } from '../world/spaceport.ts'
import { closestSite, terraGround, walkTerra } from '../world/terra.ts'
import { fieldTarget } from '../world/survey.ts'

const dt = 1 / 60
// kg, newtons and seconds. A full pack delivers about 600 m/s in vacuum.
export const packCapacity = 22
export const packDryMass = 78
export const packThrust = 320
export const packIsp = 246
// Early EVA checkpoints stored a 24 m/s budget. Preserve the remaining fraction.
export const packFuel = (w: Partial<Walk>) => w.propellant ?? packCapacity * clamp((w.fuel ?? 24) / 24)
export const packAcceleration = (w: Partial<Walk>) => packThrust / (packDryMass + packFuel(w))
export interface WalkControls {
  steer: number
  trim: number
  lift?: number
}
export interface Walk {
  fuel?: number
  moved?: boolean
  pace?: number
  x: number
  z: number
  propellant: number
  rcs: boolean
  bearing?: number
  heading?: number
  jump?: {
    vx: number
    vz: number
    velocity: number
    height: number
    jet?: { x: number; y: number; z: number }
  }
}
export const newWalk = (): Walk => ({ x: 3, z: 0, propellant: packCapacity, rcs: false })

export function nearbyActions(f: Flight) {
  if (!f.eva || !f.walk || f.walk.jump) return []
  const actions = []
  const distance = Math.hypot(f.walk.x, f.walk.z)
  const target = fieldTarget(f)
  if (f.b.id === 2) {
    const site = closestSite(f)
    if (site && site.distance <= 4) actions.push({ id: site.id, action: 'sample', label: site.action })
  } else if (!f.samples.includes(f.b.id) && (!target || target.near)) {
    actions.push({ id: 'sample', action: 'sample', label: 'Take sample' })
  }
  if (f.fieldTrip) {
    if (distance <= 5 && padVehicle(f) && crewed(f.config))
      actions.push({ id: 'home', action: 'endSurvey', label: 'Board rocket' })
    if (distance <= 5 && packFuel(f.walk) < packCapacity)
      actions.push({ id: 'home', action: 'refillPack', label: 'Refill RCS' })
  } else if (target?.collected ? target.near : distance <= 5) {
    actions.push({ id: 'home', action: 'eva', label: 'Board' })
  }
  return actions
}

export const jumpSpeed = 3.4
const baseWalkSpeed = 5.1
// Keep ground controls predictable even at extreme gravity. Only walking
// gets this small adjustment. Airborne acceleration uses the full gravity.
export function walkSpeed(body: Body) {
  const deviation = Math.abs(body.gravity / G0 - 1)
  return baseWalkSpeed * (1 - 0.05 * clamp(deviation))
}

function groundVelocity(f: { walk?: Walk; b: Body }, { steer, trim }: WalkControls, rate = walkSpeed(f.b)) {
  const a = f.walk?.bearing ?? 0
  const speed = rate / Math.max(1, Math.hypot(steer, trim))
  return {
    vx: speed * (steer * Math.cos(a) - trim * Math.sin(a)) || 0,
    vz: speed * (-steer * Math.sin(a) - trim * Math.cos(a)) || 0,
  }
}

export function jumpOff(f: { walk?: Walk; b: Body }, controls: WalkControls) {
  const { vx, vz } = groundVelocity(f, controls)
  const walk = required(f.walk)
  if (vx || vz) walk.heading = Math.atan2(vx, vz)
  walk.jump = { vx, vz, height: 0, velocity: jumpSpeed }
}

// A jump is ballistic in the local tangent plane. Keep the vertical displacement
// independent of the terrain, then measure clearance over the new ground.
function groundChange(f: Flight, x: number, z: number, port?: ReturnType<typeof portOffset>) {
  const w = required(f.walk)
  if (x === w.x && z === w.z) return 0
  if (f.b.id === 2) return terraGround(w.x, w.z, port) - terraGround(x, z, port)
  const p = fixedPosition(f)
  const lon = Math.atan2(p.x, p.y)
  const lat = Math.atan2(p.z, Math.hypot(p.x, p.y))
  return localElevation(f.b, lon, lat, w.x, w.z) - localElevation(f.b, lon, lat, x, z)
}

// Charge for lateral and vertical impulse independently of camera azimuth.
// Releasing thrust leaves the suit coasting under local gravity.
function firePack(f: Flight, controls: WalkControls) {
  const w = required(f.walk)
  const j = required(w.jump)
  if (!w.rcs) return
  const { vx, vz } = groundVelocity(f, controls, 1)
  const vertical = controls.lift ?? 0
  const demand = Math.abs(vertical) + Math.hypot(vx, vz)
  if (!demand) return
  const fuel = packFuel(w)
  const exhaust = packIsp * G0
  const burnt = Math.min(fuel, (packThrust * demand * dt) / exhaust)
  // Integrate F/m as the suit gets lighter, including the last partial tick.
  const acceleration = (-exhaust * Math.log1p(-burnt / (packDryMass + fuel))) / (dt * demand)
  j.jet = { x: vx * acceleration, y: vertical * acceleration, z: vz * acceleration }
  w.propellant = fuel - burnt
  if (!w.propellant) w.rcs = false
}

export function stepEva(f: Flight, controls: WalkControls) {
  const w = required(f.walk)
  if (!w.jump && w.rcs && (controls.lift ?? 0) * packAcceleration(w) > f.b.gravity) {
    const { vx, vz } = groundVelocity(f, controls)
    // Run off a slope along its tangent, just as on level ground.
    const velocity = -groundChange(f, w.x + vx * dt, w.z + vz * dt) / dt
    w.jump = { vx, vz, velocity, height: 0 }
  }
  const { jump } = w
  if (!jump && !controls.steer && !controls.trim) return
  if (f.fieldTrip) w.moved = true
  if (jump) {
    jump.vx ??= 0
    jump.vz ??= 0
    delete jump.jet
    firePack(f, controls)
  }
  const { vx, vz } = jump ?? groundVelocity(f, controls)
  const jet = jump?.jet
  const extent = f.b.id === 2 ? Infinity : 96
  let x = clamp(w.x + (vx + 0.5 * (jet?.x ?? 0) * dt) * dt, -extent, extent)
  let z = clamp(w.z + (vz + 0.5 * (jet?.z ?? 0) * dt) * dt, -extent, extent)
  const port = f.b.id === 2 && f.landed ? portOffset(f) : null
  if (f.b.id === 2) {
    const next = walkTerra(f, x, z, port)
    if (jump && next.x !== x) jump.vx = 0
    if (jump && next.z !== z) jump.vz = 0
    x = next.x
    z = next.z
  }
  if (jump) {
    const previous = jump.height
    const acceleration = (jet?.y ?? 0) - f.b.gravity
    jump.height += (jump.velocity + 0.5 * acceleration * dt) * dt + groundChange(f, x, z, port)
    jump.velocity += acceleration * dt
    if (jet) {
      jump.vx += jet.x * dt
      jump.vz += jet.z * dt
    }
    if (Math.abs(x) === extent) jump.vx = 0
    if (Math.abs(z) === extent) jump.vz = 0
    if (jump.height <= 0) {
      const fraction = previous / (previous - jump.height || 1)
      w.x += (x - w.x) * fraction
      w.z += (z - w.z) * fraction
      delete w.jump
      return
    }
  } else if (x !== w.x || z !== w.z) {
    w.heading = Math.atan2(x - w.x, z - w.z)
  }
  w.x = x
  w.z = z
}

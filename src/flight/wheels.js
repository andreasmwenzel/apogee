import { geometry, partOf } from '../vehicle/assembly.js'
import { terraFlux } from '../world/ephemeris.js'
import { clamp } from './orbital-math.js'

// Derive installed hardware from the retained stack, including older saves.
// The shared bus stores a charge fraction so discarded banks take their share.
const systems = new WeakMap()
export function wheelSystem(config, count = Infinity) {
  const saved = systems.get(config)
  if (saved?.count === count) return saved
  const system = { count, torque: 0, roll: 0, battery: 0, generation: 0 }
  function add(p, copies) {
    system.torque += (p.torque ?? 0) * copies
    system.roll += (p.rollTorque ?? p.torque ?? 0) * copies
    system.battery += (p.battery ?? 0) * copies
    system.generation += (p.generation ?? 0) * copies
  }
  for (const { n, p } of geometry(config, count).rows) {
    add(p, 1)
    for (const side of n.sides) if (side.slot === 'utility') add(partOf(side), side.copies)
  }
  systems.set(config, system)
  return system
}

// Project the requested pointing direction into the two steering axes.
// This keeps holds continuous across vertical flight and banked turns.
function targetRates(f, velocity) {
  const radial = f.hold === 'up' || f.hold === 'down'
  const target = radial ? 0 : Math.atan2(velocity.horizontal, velocity.vr)
  const reverse = f.hold === 'retrograde' || f.hold === 'down' ? -1 : 1
  const heading = Math.atan2(velocity.vn, velocity.vt) - f.yaw
  const along = reverse * Math.sin(target) * Math.cos(heading)
  const up = reverse * Math.cos(target)
  const right = along * Math.cos(f.pitch) - up * Math.sin(f.pitch)
  const north = reverse * Math.sin(target) * Math.sin(heading)
  const forward = along * Math.sin(f.pitch) + up * Math.cos(f.pitch)
  const distance = Math.hypot(right, north)
  if (distance < 1e-10) return { pitch: forward < 0 ? 1 : 0, yaw: 0 }
  const gain = (2 * Math.atan2(distance, forward)) / distance
  return {
    pitch: gain * (right * Math.cos(f.bank) + north * Math.sin(f.bank)),
    yaw: gain * (north * Math.cos(f.bank) - right * Math.sin(f.bank)),
  }
}

// The rate controller also spends torque braking after key release. Limit
// each axis first, then scale all wheel motors together on the last charge.
export function attitudeTorque(f, inertia, dt, gimbal, steer, yaw, roll, velocity) {
  const system = wheelSystem(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  const limit = f.wheels === false ? 0 : system.torque
  const rollLimit = f.wheels === false ? 0 : system.roll
  const target = velocity && targetRates(f, velocity)
  const decay = dt > 0 ? -Math.expm1(-2.3 * dt) / dt : 2.3
  function demand(input, rate, moment, max, goal) {
    if (!max) return 0
    const acceleration = max / moment
    // Reserve room to brake before the target, especially on long stacks.
    const desired =
      goal == null
        ? input * Math.min(1.8, acceleration / 2.3)
        : Math.sign(goal) * Math.min(1.8, Math.abs(goal), Math.sqrt(acceleration * Math.abs(goal)))
    return clamp(((desired - (rate ?? 0)) * decay) / acceleration, -1, 1)
  }
  const p = demand(steer, f.rate, inertia.pitch, limit + gimbal, target?.pitch)
  const y = demand(yaw, f.yawRate, inertia.yaw, limit + gimbal, target?.yaw)
  const r = demand(roll, f.rollRate, inertia.roll, rollLimit)
  const cost = ((limit * (Math.abs(p) + Math.abs(y)) + rollLimit * Math.abs(r)) * dt) / 25000
  const stored = (f.wheelCharge ?? 1) * system.battery
  const power = cost > 0 ? Math.min(1, stored / cost) : 1
  if (cost > 0) f.wheelCharge = cost >= stored ? 0 : (stored - cost) / system.battery
  return {
    pitch: p * (gimbal + limit * power),
    yaw: y * (gimbal + limit * power),
    roll: r * rollLimit * power,
  }
}

export function recharge(f, dt) {
  if ((f.wheelCharge ?? 1) >= 1) return
  const system = wheelSystem(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  const solar = (system.generation * (f.irradiance ?? 0)) / terraFlux
  const alternator = f.thrust > 0 ? 4 * f.throttle : 0
  f.wheelCharge = clamp(f.wheelCharge + ((solar + alternator) * dt) / system.battery)
}

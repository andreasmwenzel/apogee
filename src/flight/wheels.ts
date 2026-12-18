import type { Part } from '../vehicle/catalog.ts'
import type { Design } from '../vehicle/parts.ts'
import type { Flight } from './sim.ts'
import { geometry, partOf } from '../vehicle/assembly.ts'
import { terraFlux } from '../world/ephemeris.ts'
import { clamp } from './orbital-math.ts'

export const holdModes = ['free', 'prograde', 'retrograde', 'up', 'down'] as const
export type HoldMode = (typeof holdModes)[number]
export function isHoldMode(value: unknown): value is HoldMode {
  return holdModes.some((mode) => mode === value)
}

// Derive installed hardware from the retained stack, including older saves.
// The shared bus stores a charge fraction so discarded banks take their share.
type Velocity = { horizontal: number; vr: number; vt: number; vn: number }
type Inertia = { pitch: number; yaw: number; roll: number }
interface WheelSystem {
  count: number
  torque: number
  roll: number
  battery: number
  generation: number
}
const systems = new WeakMap<Design, WheelSystem>()
export function wheelSystem(config: Design, count = Infinity) {
  const saved = systems.get(config)
  if (saved?.count === count) return saved
  const system = { count, torque: 0, roll: 0, battery: 0, generation: 0 }
  function add(p: Part, copies: number) {
    const torque = 'torque' in p ? (p.torque ?? 0) : 0
    system.torque += torque * copies
    system.roll += ('rollTorque' in p ? (p.rollTorque ?? torque) : torque) * copies
    system.battery += ('battery' in p ? (p.battery ?? 0) : 0) * copies
    system.generation += ('generation' in p ? (p.generation ?? 0) : 0) * copies
  }
  const { rows, sideRank } = geometry(config, count)
  for (const { n, p } of rows) {
    add(p, 1)
    for (const side of n.sides)
      if (side.slot === 'utility' && (!side.onRadial || count >= sideRank)) add(partOf(side), side.copies)
  }
  systems.set(config, system)
  return system
}

// Project the requested pointing direction into the two steering axes.
// This keeps holds continuous across vertical flight and banked turns.
function targetRates(f: Flight, velocity: Velocity) {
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
export function attitudeTorque(
  f: Flight,
  inertia: Inertia,
  dt: number,
  gimbal: number,
  steer: number,
  yaw: number,
  roll: number,
  velocity: Velocity | null,
) {
  const system = wheelSystem(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  const limit = f.wheels === false ? 0 : system.torque
  const rollLimit = f.wheels === false ? 0 : system.roll
  const target = velocity && targetRates(f, velocity)
  const decay = dt > 0 ? -Math.expm1(-2.3 * dt) / dt : 2.3
  function demand(input: number, rate: number | undefined, moment: number, max: number, goal?: number) {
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

export function recharge(f: Flight, dt: number) {
  if ((f.wheelCharge ?? 1) >= 1) return
  const system = wheelSystem(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
  const solar = (system.generation * (f.irradiance ?? 0)) / terraFlux
  const alternator = (f.thrust ?? 0) > 0 ? 4 * f.throttle : 0
  f.wheelCharge = clamp((f.wheelCharge ?? 1) + ((solar + alternator) * dt) / system.battery)
}

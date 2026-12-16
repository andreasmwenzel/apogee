import { required } from '../required.ts'
import type { Flight } from '../flight/sim.ts'
import { jumpSpeed, walkSpeed, packAcceleration, type Walk } from '../flight/eva.ts'
import { clamp, G0, wrap } from '../flight/orbital-math.ts'

export type Ground = (x: number, z: number) => number
export type Pose = ReturnType<typeof pose>
const frameKeys = [
  't',
  'x',
  'z',
  'heading',
  'turn',
  'phase',
  'speed',
  'rise',
  'cameraRise',
  'air',
  'vertical',
  'jetX',
  'jetY',
  'jetZ',
  'impact',
  'reach',
] as const
type Frame = Record<(typeof frameKeys)[number], number>

const { sin, cos, PI } = Math
const strideLength = 2.52
const stance = 0.18
const mix = (a: number, b: number, u: number) => a + (b - a) * u
function ease(x: number) {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}

// Advance only with the 60 Hz simulation. Rendering can sample these two poses
// at any refresh rate without advancing a stride or modifying the checkpoint.
export function createEvaMotion() {
  let walk: Walk | undefined, previous: Frame, current: Frame
  let aim: number, x: number, z: number, airborne: boolean, landed: number, collected: number, samples: number
  function tick(f: Flight) {
    const w = required(f.walk)
    const { jump } = w
    const rise = jump?.height ?? 0
    const count = f.samples.length + (f.fieldSamples ?? 0)
    if (walk !== w) {
      walk = w
      samples = count
      airborne = !!jump
      landed = collected = -Infinity
      x = w.x
      z = w.z
      aim = w.heading ?? 0
      previous = current = {
        t: f.t,
        x,
        z,
        heading: aim,
        turn: 0,
        phase: 0,
        speed: 0,
        rise,
        cameraRise: rise,
        air: jump ? ease(rise / 0.45) : 0,
        vertical: jump?.velocity ?? 0,
        jetX: 0,
        jetY: 0,
        jetZ: 0,
        impact: 0,
        reach: 0,
      }
      return
    }
    if (current.t === f.t) return
    if (airborne && !jump) landed = f.t
    if (count > samples) collected = f.t
    samples = count
    airborne = !!jump
    previous = current
    // Two stages round out abrupt starts, reversals and camera stops. Unwrap
    // the facing direction before interpolating through north.
    x = mix(x, w.x, 0.43)
    z = mix(z, w.z, 0.43)
    const px = mix(previous.x, x, 0.43)
    const pz = mix(previous.z, z, 0.43)
    aim += wrap((w.heading ?? 0) - aim) * 0.32
    const heading = mix(previous.heading, aim, 0.29)
    const distance = Math.hypot(px - previous.x, pz - previous.z)
    const speed = clamp((distance * 60) / walkSpeed(f.b))
    const vertical = jump?.velocity ?? 0
    const lift = ease(rise / 0.45)
    const air = mix(previous.air, lift, 0.48)
    const age = (f.t - landed) / 0.105
    const pickup = f.t - collected
    current = {
      t: f.t,
      x: px,
      z: pz,
      heading,
      turn: mix(previous.turn, clamp((heading - previous.heading) * 5, -1, 1), 0.32),
      phase: previous.phase + (distance / strideLength) * (1 - air),
      speed,
      rise,
      vertical,
      air,
      cameraRise: mix(previous.cameraRise, rise, 0.215),
      jetX: mix(previous.jetX, (jump?.jet?.x ?? 0) / packAcceleration(w), 0.52),
      jetY: mix(previous.jetY, (jump?.jet?.y ?? 0) / packAcceleration(w), 0.52),
      jetZ: mix(previous.jetZ, (jump?.jet?.z ?? 0) / packAcceleration(w), 0.52),
      impact: age < 7 ? age * Math.exp(1 - age) : 0,
      reach: ease(pickup / 0.36) * ease((1.02 - pickup) / 0.5) * (1 - speed) * (1 - air),
    }
  }
  function sample(f: Flight, fraction: number) {
    if (!walk || walk !== f.walk) tick(f)
    const p = { ...current }
    for (const key of frameKeys) p[key] = mix(previous[key], current[key], fraction)
    return pose(p, clamp(1 - f.b.gravity / G0))
  }
  return { tick, sample }
}

function pose(p: Frame, lowGravity: number) {
  const { t, speed, phase, air, impact, turn, reach } = p
  const cycle = 2 * PI * phase
  const stride = speed * (1 - air)
  const drive = stride * cos(cycle + 0.58)
  const ascent = clamp(p.vertical / jumpSpeed, -1, 1)
  const tuck = air * (0.8 + 0.23 * ascent + 0.07 * sin(3.4 * t))
  const idle = (1 - speed) * (1 - air) * (1 - reach)
  const breath = sin(2.45 * t + 0.32 * sin(0.83 * t))
  const blink = ease(Math.abs(((t + 2.2 + 0.24 * sin(t * 1.3)) % 4.1) - 2.05) / 0.112)
  const side = p.jetX * cos(p.heading) - p.jetZ * sin(p.heading)
  const forward = p.jetX * sin(p.heading) + p.jetZ * cos(p.heading)
  const lean =
    0.12 * forward + speed * (0.19 - 0.05 * lowGravity) + 0.15 * tuck + 0.28 * impact + 0.81 * reach
  const bank = -0.15 * side - turn * 0.19 + 0.045 * stride * sin(cycle + 0.67) + idle * 0.025 * sin(t * 1.63)
  const look = 0.32 * turn + idle * (0.19 * sin(1.14 * t) + 0.09 * sin(2.03 * t)) - 0.21 * reach
  const hover = 0.09 + 0.074 * sin(t * 3) - 0.14 * impact - 0.23 * reach
  return {
    ...p,
    side,
    forward,
    lowGravity,
    cycle,
    stride,
    drive,
    tuck,
    ascent,
    breath,
    blink,
    lean,
    bank,
    look,
    hover,
  }
}

// A planted foot travels backwards at ground speed. The return stroke
// matches that velocity and lifts the trailing heel before the knee swings through.
function foot(p: Pose, side: number, ground: Ground, base: number) {
  const { phase, stride, heading, air, tuck, reach } = p
  const step = (phase + (side === 1 ? 0 : 0.5)) % 1
  const u = clamp((step - stance) / (1 - stance))
  const swing = sin(PI * u) ** 2 * stride
  const trail = cos(PI * u)
  // Brake just after toe-off, then sweep forward and match speed at contact.
  const brake = 0.072
  const edge = Math.min(u, 1 - u)
  const span = (stance + brake * (1 - stance)) / 2
  const swingZ =
    edge < brake
      ? Math.sign(u - 0.5) * (span - (0.5 * (1 - stance) * (brake - edge) ** 2) / brake)
      : -span * cos((PI * (u - brake)) / (1 - 2 * brake))
  const float = sin(p.t * 2.65 + p.cycle) * air
  const z =
    stride * strideLength * (step < stance ? stance / 2 - step : swingZ) +
    side * (0.18 * air + 0.055 * float + 0.155 * reach)
  const x = side * 0.136
  const groundAt = (d: number) =>
    ground(p.x + x * cos(heading) + d * sin(heading), p.z - x * sin(heading) + d * cos(heading))
  const slope = clamp((groundAt(z + 0.23) - groundAt(z - 0.142)) / 0.372, -0.45, 0.45)
  const pitch =
    -Math.atan(slope) * (1 - air) +
    swing * (0.28 + 0.61 * trail) +
    tuck * (0.36 - side * 0.21) +
    0.095 * float
  const roll = sin(pitch) + slope * cos(pitch)
  const sole =
    0.123 * (cos(pitch) - slope * sin(pitch) * (1 - air)) + Math.max(0.23 * roll, -0.142 * roll) * (1 - air)
  const lift =
    swing * (0.19 + 0.065 * trail + 0.27 * trail ** 2) + tuck * (0.19 - side * 0.033) - side * 0.038 * float
  const y = sole + lift + (groundAt(z) - base) * (1 - air)
  return { z, y, pitch }
}

export function legs(p: Pose, ground: (x: number, z: number) => number = () => 0) {
  const base = ground(p.x, p.z)
  const feet = [-1, 1].map((side) => foot(p, side, ground, base))
  const bounce = 0.037 + 0.01 * p.lowGravity
  let bob =
    -0.012 -
    p.stride * (0.045 + bounce * cos(2 * p.cycle - 2 * PI * stance)) -
    0.136 * p.impact -
    0.287 * p.reach
  // Lower the hips smoothly when either planted leg would overextend.
  for (const { z, y } of feet) {
    const limit = y + Math.sqrt(Math.max(0, 0.608 ** 2 - z * z)) - 0.732
    bob = Math.min(bob, limit) - 0.012 * clamp(1 - Math.abs(limit - bob) / 0.048) ** 2
  }
  const posed = feet.map((foot) => {
    const down = 0.732 + bob - foot.y
    const a = 0.31,
      b = 0.299
    const knee = Math.acos(clamp((down ** 2 + foot.z ** 2 - a * a - b * b) / (2 * a * b), -1, 1))
    const hip = -Math.atan2(foot.z, down) - Math.atan2(b * sin(knee), a + b * cos(knee))
    return { ...foot, hip, knee, ankle: foot.pitch - hip - knee }
  })
  return { bob, feet: posed }
}

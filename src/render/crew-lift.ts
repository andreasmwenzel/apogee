import { required } from '../required.ts'
import type { geometry } from '../vehicle/assembly.ts'
import type { Pose } from './eva-motion.ts'
import type { Flight } from '../flight/sim.ts'
import { clamp } from '../flight/orbital-math.ts'
import { crewed } from '../vehicle/parts.ts'
import { padVehicle } from '../world/spaceport.ts'

type Layout = ReturnType<typeof geometry>
export type Ride = ReturnType<typeof egress>

const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// The crew steps out at the command module. Movement takes control
// immediately, including on a restored survey or with reduced motion.
export function egress(f: Flight, layout: Layout, reduced: boolean) {
  const walk = required(f.walk)
  const ride =
    !reduced && !walk.pace && !walk.moved && !walk.jump && f.t < 2.4 && padVehicle(f) && crewed(f.config)
  const t = ride ? f.t : 3
  const step = smooth(t / 0.65)
  const down = smooth((t - 0.65) / 1.65)
  return {
    x: step === 1 ? walk.x : 0.8 + (walk.x - 0.8) * step,
    height: ride ? (layout.rows[0].base + 0.45) * (1 - down) : 0,
    follow: smooth(t / 2.4),
    step,
  }
}

export function liftPose(pose: Pose, ride: Ride | false | undefined) {
  if (!ride || ride.step === 1) return pose
  const phase = ride.step * 1.3
  const cycle = 2 * Math.PI * phase
  const stride = Math.sin(Math.PI * ride.step)
  return {
    ...pose,
    x: ride.x,
    heading: Math.PI / 2,
    phase,
    cycle,
    speed: stride,
    stride,
    drive: stride * Math.cos(cycle + 0.58),
  }
}

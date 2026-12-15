import { clamp } from '../flight/orbital-math.js'
import { crewed } from '../vehicle/parts.js'
import { padVehicle } from '../world/spaceport.js'

const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// The crew steps out at the command module. Movement takes control
// immediately, including on a restored survey or with reduced motion.
export function egress(f, layout, reduced) {
  const ride =
    !reduced &&
    !f.walk.pace &&
    !f.walk.moved &&
    !f.walk.jump &&
    f.t < 2.4 &&
    padVehicle(f) &&
    crewed(f.config)
  const t = ride ? f.t : 3
  const step = smooth(t / 0.65)
  const down = smooth((t - 0.65) / 1.65)
  return {
    x: step === 1 ? f.walk.x : 0.8 + (f.walk.x - 0.8) * step,
    height: ride ? (layout.rows[0].base + 0.45) * (1 - down) : 0,
    follow: smooth(t / 2.4),
    step,
  }
}

export function liftPose(pose, ride) {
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

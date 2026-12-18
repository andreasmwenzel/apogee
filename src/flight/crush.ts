import { impactDefaults } from './impact-settings.ts'
// Specific energy budget along a stack, in (m/s)^2. An axial failure
// consumes part of the incoming energy before the next joint is tested.
// A broadside contact loads all exposed sections in parallel.
export function crushLine(speed: number, broadside = false, absorption = impactDefaults.crush) {
  let remaining = speed
  return {
    get speed() {
      return remaining
    },
    fails(limit: number) {
      return remaining > limit
    },
    absorb(limit: number) {
      if (!broadside) remaining = Math.sqrt(Math.max(0, remaining ** 2 - absorption * limit ** 2))
    },
  }
}

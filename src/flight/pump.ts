import { advancePipes, pipeFlow, plumbed } from './pipe-flow.ts'
import type { Stage } from '../vehicle/assembly.ts'

// Analytical orbits can advance by many periods in one call. Pumps use
// elapsed mission time, independent of orbital phase and throttle commands.
export function coastPumps(stack: Stage[], elapsed: number) {
  if (!(elapsed > 0)) return
  if (plumbed(stack)) {
    const seen = new Map<string, number>()
    while (elapsed > 0) {
      const flow = pipeFlow(stack, 0)
      // A circulating network can revisit the same balances indefinitely.
      // Only skip exact repeats, and only when another boundary is due.
      if (flow.limit < elapsed) {
        const key = Array.from(flow.ports.values(), (p) => p.tank.fuel).join(',')
        const previous = seen.get(key)
        if (previous !== undefined && previous > elapsed) {
          elapsed %= previous - elapsed
          seen.clear()
        } else if (seen.size < 256) seen.set(key, elapsed)
      }
      const dt = Math.min(flow.limit, elapsed)
      if (!(dt > 0)) break
      advancePipes(stack, flow, dt)
      elapsed -= dt
    }
  }
}

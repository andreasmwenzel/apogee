import { advancePipes, pipeFlow, plumbed } from './pipe-flow.ts'
import { fuelPump, parallel, type Stage } from '../vehicle/assembly.ts'
import { G0 } from './orbital-math.ts'

export function hasPump(stack: Stage[]) {
  return parallel(stack[0]) && !!stack[0].pump && !!stack[1]
}

// The pump is independent of engine ignition and throttle. The receiving
// engine can use incoming fuel immediately, even at an empty tank.
export function pumpRates(stack: Stage[], throttle: number) {
  const [side, core] = stack
  const inward = side.pump === 'inward'
  const from = inward ? side : core
  const to = inward ? core : side
  const demand = (s: Stage) =>
    s.waiting || (s === core && side.airStart) || !s.force ? 0 : (throttle * s.force) / (G0 * s.isp)
  const sourceBurn = from.fuel > 0 ? demand(from) : 0
  const capacity = from.fuel > 0 ? fuelPump.rate * (side.copies ?? 1) : 0
  const targetBurn = to.fuel > 0 ? demand(to) : Math.min(demand(to), capacity)
  const transfer = to.fuel < to.full ? capacity : Math.min(capacity, targetBurn)
  const drain = sourceBurn + transfer
  const gain = transfer - targetBurn
  // Split a burn at the next empty or full tank. Rates are constant in between.
  const limit = Math.min(
    drain ? from.fuel / drain : Infinity,
    gain > 0 ? (to.full - to.fuel) / gain : gain < 0 ? -to.fuel / gain : Infinity,
  )
  return { from, to, sourceBurn, targetBurn, transfer, drain, gain, limit }
}

export function advancePump(rates: ReturnType<typeof pumpRates>, dt: number) {
  const { from, to, drain, gain } = rates
  from.fuel = drain && dt >= from.fuel / drain ? 0 : from.fuel - drain * dt
  if (gain > 0 && dt >= (to.full - to.fuel) / gain) to.fuel = to.full
  else if (gain < 0 && dt >= -to.fuel / gain) to.fuel = 0
  else to.fuel += gain * dt
}

// Predict separation at the pilot's current throttle, including any change
// in flow when the other tank empties or fills before the side tanks do.
export function secondsToSideEmpty(stack: Stage[], throttle: number) {
  const tanks = stack.slice(0, 2).map((s) => ({ ...s }))
  let seconds = 0
  while (tanks[0].fuel > 0) {
    const rates = pumpRates(tanks, throttle)
    if (!Number.isFinite(rates.limit)) return Infinity
    advancePump(rates, rates.limit)
    seconds += rates.limit
  }
  return seconds
}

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
  } else if (hasPump(stack)) {
    const rates = pumpRates(stack, 0)
    advancePump(rates, Math.min(rates.limit, elapsed))
  }
}

import { parallel, type Stage } from '../vehicle/assembly.ts'
import { G0 } from './orbital-math.ts'

// Assembly currently allows one symmetric group of side engines on the lowest
// core. Its copies have identical tanks and loads, so each owns fuel / copies.
export function crossfeed(stack: Stage[]) {
  const side = stack[0]
  return parallel(side) && stack.length > 1 && side.feed != null && side.feed !== 'closed'
}

export function engineSupplied(stack: Stage[], index: number) {
  const stage = stack[index]
  return (
    !!stage &&
    !stage.waiting &&
    stage.force > 0 &&
    (index === 0 || (index === 1 && stack[0].airStart === false)) &&
    (stage.fuel > 0 || (crossfeed(stack) && stack[1 - index].fuel > 0))
  )
}

export function fuelSource(stack: Stage[]) {
  if (!crossfeed(stack)) return 'local'
  const [side, core] = stack
  if (!side.fuel && !core.fuel) return 'empty'
  if (!side.fuel) return 'core'
  if (!core.fuel) return 'outer'
  return side.feed === 'together' ? 'together' : side.feed === 'core' ? 'core' : 'outer'
}

// Draw once for all firing engines. With equal priority, the same fraction
// leaves each tank. At depletion, the other supply covers the rest of the tick.
export function drawShared(stack: Stage[], requested: number) {
  const [side, core] = stack
  const total = side.fuel + core.fuel
  if (requested >= total) {
    side.fuel = core.fuel = 0
    return total
  }
  if (side.feed === 'together') {
    const fraction = (total - requested) / total
    side.fuel *= fraction
    core.fuel *= fraction
  } else {
    const first = side.feed === 'outer' ? side : core
    const second = first === side ? core : side
    const used = Math.min(first.fuel, requested)
    first.fuel -= used
    second.fuel = Math.max(0, second.fuel - (requested - used))
  }
  return requested
}

export const massFlow = (s: Stage) => s.force / (G0 * s.isp)

// Separation is planned when the outer tanks empty. Manual flight may
// continue drawing from the core after that point.
export function fuelToSeparation(stack: Stage[]) {
  const [side, core] = stack
  return !side.fuel || side.feed === 'outer' ? side.fuel : side.fuel + core.fuel
}

import type { Flight } from './sim.ts'
import { parts } from '../vehicle/catalog.ts'
import { clamp } from './orbital-math.ts'

// The HUD and line failures use the same instantaneous limits. A packed
// canopy can be staged in vacuum and will wait for air to inflate it.
export function deploymentSafety(f: Flight, index: number, q = f.q) {
  const p = parts.chute[index]
  if (f.heatFlux > p.maxHeat) return { state: 'Unsafe', reason: 'Excess heat' }
  if (q > p.maxQ) return { state: 'Unsafe', reason: 'Excess pressure' }
  if (f.heatFlux >= 0.75 * p.maxHeat) return { state: 'Risky', reason: 'High heat' }
  if (q >= 0.75 * p.maxQ) return { state: 'Risky', reason: 'High pressure' }
  if (!q) return { state: 'Risky', reason: 'No airflow' }
  return { state: 'Safe', reason: 'Within limits' }
}

export function canopyArea(f: Flight, q: number, dt: number) {
  if (!f.chuteDeployed && !f.chute) return 0
  let area = 0
  f.chute = 0
  for (const pack of f.chutes) {
    if (!pack.deployed || pack.torn) continue
    const p = parts.chute[pack.index]
    const safety = deploymentSafety(f, pack.index, q)
    // Reefing limits opening force but cannot shrink a canopy already open.
    if (safety.state === 'Unsafe' || q * p.area * pack.open ** 2 > 2 * p.openingLoad) {
      pack.torn = true
      pack.open = 0
      f.event = p.name + ' lost · ' + (f.heatFlux > p.maxHeat ? 'Heat damage' : 'Lines torn')
      continue
    }
    const limit = Math.min(1, Math.sqrt(p.openingLoad / Math.max(1, q * p.area)))
    const rate = p.inflation * clamp(Math.sqrt(q / 100))
    pack.open = Math.max(pack.open, Math.min(limit, pack.open + dt * rate))
    f.chute = Math.max(f.chute, pack.open)
    area += pack.copies * p.area * pack.open ** 2
  }
  f.chuteTorn = f.chutes.some((p) => p.torn)
  return area
}

import type { Flight } from './sim.ts'
import { parallel } from '../vehicle/assembly.ts'
import { absorbedRadiation, emission, hullCapacity, thermalLimit } from './thermal.ts'

// Retain the game's internal waste heat per square metre of hull. Alone it
// holds a bare craft near 198 K in deep space. No battery draw is modeled.
const internalHeat = 72

// Simplified stagnation heating and lumped shield energy balance. Calibrated
// for this game's compact worlds, not an engineering or safety model.
export function loads(
  f: Flight,
  rho: number,
  speed: number,
  dt: number,
  alignment = -1,
  contactPending = false,
  noExternalHeat = false,
) {
  // Only the exposed base carries ablator. A nose-first entry bypasses it.
  const protectedFace = f.capsule && alignment < -0.5
  const nose = protectedFace ? 1.3 : 0.45
  const flux = 1.74e-4 * Math.sqrt(rho / nose) * speed ** 3
  f.heatFlux = flux
  const cooling =
    1 + 0.2 * ((f.stages[0]?.radiators ?? 0) + (parallel(f.stages[0]) ? (f.stages[1]?.radiators ?? 0) : 0))
  const incident = absorbedRadiation(f)
  const environment = noExternalHeat ? 0 : incident
  const trapped = Math.min(1, rho / 0.45)
  const capacity = hullCapacity(f)
  const pieces = Math.max(1, Math.ceil(dt / 5))
  const step = dt / pieces
  for (let i = 0; i < pieces; i++) {
    const temp = f.temperature
    const air = trapped * (85 + 6 * (285 - temp))
    const loss = cooling * emission * temp ** 3
    const net = flux + environment + internalHeat + air - loss * temp
    // Integrate the local cooling slope over long coasts. Atmospheric
    // substeps keep the original energy budget for finite ablation.
    const slope = 4 * loss
    const scale = (step * slope) / capacity
    let energy = net * step
    if (!rho && scale > 1e-6) energy *= -Math.expm1(-scale) / scale
    if (protectedFace) {
      // Consume a finite ablative layer once the face reaches pyrolysis.
      const excess = Math.max(0, energy + (temp - 1250) * capacity)
      const absorbed = Math.min(excess, (f.shield ?? 0) * 12e6)
      f.shield = (f.shield ?? 0) - absorbed / 12e6
      energy -= absorbed
    }
    f.temperature = Math.max(3, temp + energy / capacity)
  }
  if (!contactPending) f.peakHeat = Math.max(f.peakHeat, f.temperature)
  f.peakG = Math.max(f.peakG, f.gLoad)
  f.load = Math.max(f.gLoad / (f.capsule ? 32 : 16), f.q / (f.capsule ? 370000 : 180000))
  f.stress = Math.max(0, f.stress + dt * (f.load > 1 ? f.load - 1 : -0.5))
  if (!contactPending && f.temperature > thermalLimit(f)) f.end = 'Thermal failure'
  else if (f.stress > 1.5) f.end = 'Structural failure'
  if (f.end) f.throttle = 0
  return environment
}

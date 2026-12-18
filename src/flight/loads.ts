import type { Flight } from './sim.ts'
import { parallel } from '../vehicle/assembly.ts'
import { sunlight, terraFlux } from '../world/ephemeris.ts'

// One exterior temperature for the vehicle. Average insolation over a
// convex hull and approximate diffuse infrared from the planet's solid angle.
// Cache only scalar samples so checkpoint replay has identical heating.
function externalHeat(f: Flight, rho: number) {
  if (f.solarSample === undefined || f.solarBody !== f.b.id || Math.abs(f.t - f.solarSample) >= 1) {
    f.irradiance = terraFlux * sunlight(f.bodies, f.b, f.t, f).flux
    f.solarSample = f.t
    f.solarBody = f.b.id
  }
  const r = Math.hypot(f.x, f.y, f.z)
  const view = f.b.id ? (1 - Math.sqrt(Math.max(0, 1 - (f.b.R / r) ** 2))) / 2 : 0
  const trapped = Math.min(1, rho / 0.45)
  return 0.69 * 0.25 * (f.irradiance ?? 0) + view * 190 + 72 + trapped * (85 + 6 * (285 - f.temperature))
}

// Simplified stagnation heating and lumped shield energy balance. Calibrated
// for this game's compact worlds, not an engineering or safety model.
export function loads(f: Flight, rho: number, speed: number, dt: number, alignment = -1) {
  // Only the exposed base carries ablator. A nose-first entry bypasses it.
  const protectedFace = f.capsule && alignment < -0.5
  const nose = protectedFace ? 1.3 : 0.45
  const flux = 1.74e-4 * Math.sqrt(rho / nose) * speed ** 3
  f.heatFlux = flux
  const temp = f.temperature
  const cooling =
    1 + 0.2 * ((f.stages[0]?.radiators ?? 0) + (parallel(f.stages[0]) ? (f.stages[1]?.radiators ?? 0) : 0))
  const radiation = cooling * 0.82 * 5.67e-8 * temp ** 4
  const capacity = f.capsule ? 15800 : 22000
  let energy = (flux + externalHeat(f, rho) - radiation) * dt
  if (protectedFace) {
    // Consume a finite ablative layer once the face reaches pyrolysis.
    const excess = Math.max(0, energy + (temp - 1250) * capacity)
    const absorbed = Math.min(excess, (f.shield ?? 0) * 12e6)
    f.shield = (f.shield ?? 0) - absorbed / 12e6
    energy -= absorbed
  }
  f.temperature = Math.max(3, temp + energy / capacity)
  f.peakHeat = Math.max(f.peakHeat, f.temperature)
  f.peakG = Math.max(f.peakG, f.gLoad)
  f.load = Math.max(f.gLoad / (f.capsule ? 32 : 16), f.q / (f.capsule ? 370000 : 180000))
  f.stress = Math.max(0, f.stress + dt * (f.load > 1 ? f.load - 1 : -0.5))
  if (f.temperature > (f.capsule ? 1800 : 960)) f.end = 'Thermal failure'
  else if (f.stress > 1.5) f.end = 'Structural failure'
  if (f.end) f.throttle = 0
}

import { terraFlux, sunlight } from '../world/ephemeris.ts'
import { clamp, position } from './orbital-math.ts'
import type { Flight } from './sim.ts'

// Opaque, diffusely reflecting finish shared by all paints. Shortwave
// reflectance and longwave emissivity are separate material properties.
const reflectance = 0.31
const absorptance = 1 - reflectance
const emissivity = 0.82
export const emission = emissivity * 5.67e-8 // W/(m² K⁴)
export const bareHullCapacity = 22000 // J/(m² K)
export const bareHullLimit = 960 // K
export const hullCapacity = (f: Flight) => (f.capsule ? 15800 : bareHullCapacity)
export const thermalLimit = (f: Flight) => (f.capsule ? 1800 : bareHullLimit)

export function stagnationFlux(rho: number, speed: number, protectedFace = false) {
  const nose = protectedFace ? 1.3 : 0.45
  return 1.74e-4 * Math.sqrt(rho / nose) * speed ** 3
}

// A common diffuse albedo for the fictional worlds. A planet redistributes
// absorbed sunlight over its sphere and emits infrared even on the night side.
const albedo = 0.3

function planetLight(f: Flight) {
  const b = f.b
  if (!b.id) return 0
  const r = Math.hypot(f.x, f.y, f.z)
  const ratio = Math.min(1, b.R / r)
  // Fraction of the sky filled by the planet, averaged over a convex hull.
  const view = (1 - Math.sqrt(1 - ratio * ratio)) / 2
  const primary = b.parent ? f.bodies[b.parent] : b
  const sunlightAtPlanet = terraFlux * (f.bodies[2].D / primary.D) ** 2
  const infrared = (emissivity * (1 - albedo) * sunlightAtPlanet * view) / 4

  // Below 0.01 W/m² even full phase would shift a 285 K hull's equilibrium
  // by less than 0.003 K. Skip the orbital angles in that case.
  const reflected = absorptance * albedo * sunlightAtPlanet * view
  if (reflected < 0.01 || !r) return infrared
  const p = position(primary, f.t)
  const cosine = clamp(-(p.x * f.x + p.y * f.y) / (r * primary.D), -1, 1)
  const phase = Math.acos(cosine)
  // A distant Lambert sphere has 2/3 of the full-phase brightness of a
  // flat disk. Near the surface the visible patch follows local incidence.
  const disk = (2 / 3) * ((Math.sin(phase) + (Math.PI - phase) * cosine) / Math.PI)
  return infrared + reflected * (disk + ratio * (Math.max(0, cosine) - disk))
}

// Absorbed external radiation in W/m² for hull and fins. A quarter of a
// sphere's total area intercepts the direct beam. Keep the raw irradiance
// sample available to solar panels and checkpoint replay.
export function absorbedRadiation(f: Flight) {
  if (f.solarSample === undefined || f.solarBody !== f.b.id || Math.abs(f.t - f.solarSample) >= 1) {
    f.irradiance = terraFlux * sunlight(f.bodies, f.b, f.t, f).flux
    f.solarSample = f.t
    f.solarBody = f.b.id
  }
  return (absorptance * (f.irradiance ?? 0)) / 4 + planetLight(f)
}

// Constant exposure forecast for an isolated skin. Integrate C dT/dt =
// incoming - k T^4 exactly. A changing orbit needs fresh flux samples.
export function exposure(
  temperature: number,
  incoming: number,
  limit = bareHullLimit,
  capacity = bareHullCapacity,
  cooling = 1,
) {
  const equilibrium = (incoming / (cooling * emission)) ** 0.25
  const integral = (x: number) => (Math.atanh(x) + Math.atan(x)) / 2
  const seconds =
    temperature >= limit
      ? 0
      : equilibrium <= limit
        ? Infinity
        : ((capacity * equilibrium) / incoming) *
          (integral(limit / equilibrium) - integral(temperature / equilibrium))
  return { equilibrium, seconds }
}

export const directHeat = (flux: number) => (absorptance * terraFlux * flux) / 4

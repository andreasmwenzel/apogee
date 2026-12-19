import type { Flight } from '../flight/sim.ts'
import { clamp } from '../flight/orbital-math.ts'
import { direction, dot, sunlight } from '../world/ephemeris.ts'

// Projected sunlit area of a diffuse sphere, normalized to full phase.
export function phaseBrightness(cosine: number) {
  const c = clamp(cosine, -1, 1)
  const phase = Math.acos(c)
  return (Math.sqrt(1 - c * c) + (Math.PI - phase) * c) / Math.PI
}

// Near the ground only the local patch is visible. At altitude, include
// the crescent beyond the terminator. Camera zoom never changes the flux.
export function planetshine(cosine: number, ratio: number) {
  return ratio ** 2 * ((1 - ratio) * phaseBrightness(cosine) + ratio * Math.max(0, cosine))
}

// Below angular resolution the visible hull becomes a point source.
// Compress the intensity range for display, leaving tags as the locator.
export function distantLight(observer: Flight, target: Flight) {
  const eye = direction(target, observer)
  const sun = sunlight(observer.bodies, target.b, observer.t, target)
  const reflected = phaseBrightness(dot(eye, sun)) * sun.flux
  const brightness = Math.sqrt(reflected) * (3500 / eye.distance)
  return clamp(brightness + (target.thrust ? 0.85 : 0))
}

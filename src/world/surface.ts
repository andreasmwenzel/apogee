import type { Body } from '../world/system.ts'
import type { Measurement } from '../flight/sim.ts'
import { geology } from './geology.ts'
import { groundPoint, localScale } from './ground.ts'
import { padHeight, terraGround } from './terra.ts'
export { localScale }

export function localElevation(b: Body, lon: number, lat: number, x: number, z: number) {
  const radius = b.R * localScale
  return localScale * elevation(b, lon + x / (radius * Math.max(0.02, Math.cos(lat))), lat + z / radius)
}

export const terrainCeiling = 5500
export const hasTerrain = (b: Pick<Body, 'id'>) => ![0, 4].includes(b.id)
// Periodic in longitude. Samples are in metres, shared by mesh generation,
// radar altitude and collision, with a graded area at the launch meridian.
export function elevation(b: Body, lon: number, lat: number) {
  if (!hasTerrain(b)) return 0
  if (b.id === 2) {
    const radius = b.R * localScale
    return (terraGround(lon * radius, lat * radius) - padHeight) / localScale
  }
  const x = b.R * Math.sin(lon) * Math.cos(lat),
    z = b.R * Math.sin(lat)
  const side = b.R * (1 - Math.cos(lon) * Math.cos(lat))
  const seed = b.id * 11
  const a = x + 0.52 * z + side
  const c = z - 0.35 * x
  const hills =
    33 * Math.sin(0.0031 * a + seed) * Math.cos(0.0022 * c - seed) +
    7 * Math.cos(0.011 * a) * Math.sin(0.009 * c)
  const ridge =
    1.7 * Math.sin(0.031 * a + seed) * Math.cos(0.042 * c) + 0.35 * Math.sin(0.17 * x) * Math.sin(0.095 * z)
  const rim = Math.hypot(Math.sin(a * 0.0034 + seed), Math.sin(0.0034 * c))
  const crater = 9 * Math.exp(-(((rim - 0.59) / 0.16) ** 2)) - 16 * Math.exp(-((rim / 0.46) ** 4))
  // Landforms vary by geology. Each feature is continuous across the
  // longitude seam and participates in both collision and rendering.
  const fault = Math.sin(0.006 * a + 0.8 * Math.sin(0.002 * c))
  const trench = Math.exp(-fault * fault * 9)
  let relief = hills + ridge + crater
  switch (b.id) {
    case 1:
    case 7:
      relief = hills + ridge + crater * 1.8 + 10 * trench
      break
    case 3:
      relief = hills + ridge - 44 * trench
      break
    case 5:
    case 8:
    case 11:
      relief = 0.24 * hills + 0.25 * ridge - 15 * trench
      break
    case 9:
    case 12:
      relief = hills + ridge + 18 * Math.abs(fault)
      break
    case 10:
      relief = 0.18 * hills + ridge + crater
      break
    case 13:
      relief = hills * 0.4 + 4 * Math.sin(0.03 * c + 0.4 * fault)
      break
  }
  const grade = Math.max(0, Math.min(1, (Math.hypot(x, z, side) - 170) / 360))
  return grade * (165 + relief + 60 * (geology(b, lon, lat) - 0.5))
}

export function terrainAt(b: Body, m: Measurement, t = 0) {
  if (!hasTerrain(b) || m.alt > terrainCeiling) return 0
  const fixed = groundPoint({ b, t, x: m.ux, y: m.uy, z: m.uz })
  return elevation(b, fixed.lon, fixed.lat)
}

import type { Flight } from '../flight/sim.ts'
import { groundPoint } from './ground.ts'
import { fieldRadius, landCoverage } from './coast.ts'
import { required } from '../required.ts'
import { apronRadius, blocked, padVehicle } from './spaceport.ts'
import { clamp } from '../flight/orbital-math.ts'

function smooth(value: number, start: number, end: number) {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

export const seaLevel = -6.8
export const shoreline = (x: number) => -154 - 0.24 * x + 12 * Math.sin(x * 0.04)

// The same continuous field positions the terrain, tree roots, crew and camera.
export function valleyHeight(x: number, z: number) {
  const { sin, cos, hypot } = Math
  const radius = hypot(x, z)
  // Beyond Meridian the globe determines the coastline. Sample relief in
  // Cartesian coordinates so hills meet across the date line and at the poles.
  let region = 0
  if (radius > 420) {
    const land = landCoverage(x, z)
    if (land < 0.22 && radius >= 960) return seaLevel - 2.2
    const a = fieldRadius * sin(x / fieldRadius) * cos(z / fieldRadius)
    const b = fieldRadius * cos(x / fieldRadius) * cos(z / fieldRadius)
    const d = fieldRadius * sin(z / fieldRadius)
    const hills =
      7 * sin(a * 0.012 + b * 0.008) * cos(d * 0.014 - b * 0.005) +
      1.5 * sin(a * 0.063 - d * 0.042) * cos(b * 0.081)
    region = seaLevel + Math.max(-2.2, (land - 0.35) * 38 + hills * smooth(land, 0.22, 0.65))
    if (radius >= 960) return region
  }
  const valley =
    3.3 * sin(0.047 * x + 0.5) * sin(0.032 * z) +
    1.2 * cos(0.097 * z + 0.021 * x) +
    0.45 * sin(0.17 * x - 0.073 * z)
  // Keep the launch clearing gentle. The distant ridges are part of the
  // walking surface, with a sheltered inlet to the north.
  const ridge = sin(x * 0.015 + 0.6 * cos(z * 0.022)) * cos(z * 0.013)
  const highlands = smooth(radius, 105, 340) * (14 + 47 * ridge * ridge + 9 * sin(x * 0.031 + z * 0.021))
  const inland = z - shoreline(x)
  const shore = smooth(inland, 0, 68)
  const land = valley * smooth(radius, 4, 25) + highlands
  const sand = seaLevel + Math.max(-2.2, inland * 0.11)
  const far = smooth(radius, 420, 960)
  return (land * shore + sand * (1 - shore)) * (1 - far) + region * far
}

export function clearing(x: number, z: number) {
  const yard = Math.max(Math.abs(x + 29) - 12, Math.abs(z) - 16)
  const road = Math.max(Math.abs(x + 14) - 6, Math.abs(z) - 3)
  return Math.min(Math.hypot(x, z) - apronRadius, yard, road)
}

export function valleyFloor(x: number, z: number) {
  const blend = smooth(clearing(x, z), 2, 10)
  return valleyHeight(x, z) * blend - 0.08 * (1 - blend)
}

export const padHeight = 0.09
export function terraGround(x: number, z: number) {
  const r = Math.hypot(x, z)
  return r <= 5.5 ? padHeight : r <= apronRadius ? 0.02 : Math.max(seaLevel, valleyFloor(x, z))
}

export function afloat(f: Flight) {
  if (f.b.id !== 2 || !f.landed || f.fieldTrip) return false
  const p = groundPoint(f)
  return valleyFloor(p.x, p.z) < seaLevel
}

const sites = [
  {
    id: 'basalt',
    name: 'Basalt shelf',
    x: 23,
    z: 0,
    kind: 'rock',
    action: 'Core sample',
    finding: 'Vesicular basalt · Gas pockets preserved in lava',
  },
  {
    id: 'relay',
    name: 'Range station',
    x: -18,
    z: -45,
    kind: 'relay',
    action: 'Downlink',
    finding: 'Wind profile · High-altitude shear recorded',
  },
  {
    id: 'grove',
    name: 'Cedar hollow',
    x: 47,
    z: -56,
    kind: 'grove',
    action: 'Collect pollen',
    finding: 'Cedar pollen · Viable after exposure',
  },
  {
    id: 'quartz',
    name: 'Quartz ridge',
    x: -68,
    z: 44,
    kind: 'rock',
    action: 'Core sample',
    finding: 'Quartz seam · Piezoelectric crystal',
  },
  {
    id: 'uplink',
    name: 'South beacon',
    x: 31,
    z: 72,
    kind: 'relay',
    action: 'Calibrate',
    finding: 'Telemetry · Southern baseline established',
  },
]
export function terraSites(f: Flight | null) {
  if (!f || f.fieldTrip) return sites
  const origin = groundPoint(f)
  return sites.map((site) => ({ ...site, x: (site.x - origin.x) * origin.stretch, z: site.z - origin.z }))
}
export function closestSite(f: Flight) {
  const walk = required(f.walk)
  const found = f.findings ?? []
  return terraSites(f)
    .filter((p) => !found.includes(p.id))
    .map((p) => ({ ...p, distance: Math.hypot(p.x - walk.x, p.z - walk.z) }))
    .sort((a, b) => a.distance - b.distance)[0]
}

// Slide along walls and leave the crew within sampling range of the rocks.
// A checkpoint inside a new obstacle must still allow the player to walk out.
export function walkTerra(f: Flight, x: number, z: number) {
  const walk = required(f.walk),
    vehicle = padVehicle(f),
    sites = terraSites(f)
  const origin = groundPoint(f)
  const solid = (x: number, z: number) =>
    valleyFloor(origin.x + x / origin.stretch, origin.z + z) < seaLevel ||
    blocked(origin.x + x / origin.stretch, origin.z + z, vehicle) ||
    sites.some((p) => p.kind !== 'grove' && Math.hypot(x - p.x, z - p.z) < 2.8)
  if (!solid(walk.x, walk.z)) {
    if (solid(x, walk.z)) x = walk.x
    if (solid(x, z)) z = walk.z
  }
  return { x, z }
}

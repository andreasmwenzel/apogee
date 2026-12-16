import type { Flight } from '../flight/sim.ts'
import { required } from '../required.ts'
import { apronRadius, blocked, portOffset, padVehicle } from './spaceport.ts'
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
  const valley =
    3.3 * sin(0.047 * x + 0.5) * sin(0.032 * z) +
    1.2 * cos(0.097 * z + 0.021 * x) +
    0.45 * sin(0.17 * x - 0.073 * z)
  // Keep the launch clearing gentle. The distant ridges are part of the
  // walking surface, with a sheltered inlet to the north.
  const radius = hypot(x, z)
  const ridge = sin(x * 0.015 + 0.6 * cos(z * 0.022)) * cos(z * 0.013)
  const highlands = smooth(radius, 105, 340) * (14 + 47 * ridge * ridge + 9 * sin(x * 0.031 + z * 0.021))
  const inland = z - shoreline(x)
  const shore = smooth(inland, 0, 68)
  const land = valley * smooth(radius, 4, 25) + highlands
  const sand = seaLevel + Math.max(-2.2, inland * 0.11)
  return land * shore + sand * (1 - shore)
}

export function clearing(x: number, z: number) {
  const yard = Math.max(Math.abs(x + 29) - 12, Math.abs(z) - 16)
  const road = Math.max(Math.abs(x + 14) - 6, Math.abs(z) - 3)
  return Math.min(Math.hypot(x, z) - apronRadius, yard, road)
}

export function valleyFloor(x: number, z: number, pad?: ReturnType<typeof portOffset>) {
  if (!pad) return valleyHeight(x, z)
  const blend = smooth(clearing(x - pad.x, z - pad.z), 2, 10)
  return valleyHeight(x, z) * blend - 0.08 * (1 - blend)
}

export function terraGround(x: number, z: number, pad?: ReturnType<typeof portOffset>) {
  const r = pad ? Math.hypot(x - pad.x, z - pad.z) : Infinity
  return r <= 5.5 ? 0.09 : r <= apronRadius ? 0.02 : valleyFloor(x, z, pad)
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
  // Vary the local field around a recovered crew with its touchdown longitude.
  const a = f.fieldAngle ?? 0,
    c = Math.cos(a),
    s = Math.sin(a)
  const port = f.landed && portOffset(f)
  return sites.map((p) => {
    const x = p.x * c - p.z * s
    let z = p.z * c + p.x * s
    // Don't bury a rotated sample in a service building after a nearby landing.
    if (port && blocked(x - port.x, z - port.z, false)) z += z < port.z ? -12 : 12
    return { ...p, x, z }
  })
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
export function walkTerra(f: Flight, x: number, z: number, port: ReturnType<typeof portOffset>) {
  const walk = required(f.walk),
    vehicle = padVehicle(f),
    sites = terraSites(f)
  const solid = (x: number, z: number) =>
    z < shoreline(x) ||
    (port && blocked(x - port.x, z - port.z, vehicle)) ||
    sites.some((p) => p.kind !== 'grove' && Math.hypot(x - p.x, z - p.z) < 2.8)
  if (!solid(walk.x, walk.z)) {
    if (solid(x, walk.z)) x = walk.x
    if (solid(x, z)) z = walk.z
  }
  return { x, z }
}

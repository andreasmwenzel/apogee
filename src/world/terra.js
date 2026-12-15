import { apronRadius, blocked, portOffset, padVehicle } from './spaceport.js'
import { clamp } from '../flight/orbital-math.js'

function smooth(value, start, end) {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

// The same continuous field positions the terrain, tree roots, crew and camera.
export function valleyHeight(x, z) {
  const { sin, cos, hypot } = Math
  const valley =
    3.3 * sin(0.047 * x + 0.5) * sin(0.032 * z) +
    1.2 * cos(0.097 * z + 0.021 * x) +
    0.45 * sin(0.17 * x - 0.073 * z)
  const shore = smooth(-z - 0.28 * x, 86, 180)
  const land = (valley + Math.max(0, Math.abs(x) - 85) * 0.22) * smooth(hypot(x, z), 4, 25)
  // The beach slopes into the water just beyond the walkable patch.
  return Math.max(-6.35, land - shore * 10) - 6 * smooth(-z, 140, 167)
}

export function clearing(x, z) {
  const yard = Math.max(Math.abs(x + 29) - 12, Math.abs(z) - 16)
  const road = Math.max(Math.abs(x + 14) - 6, Math.abs(z) - 3)
  return Math.min(Math.hypot(x, z) - apronRadius, yard, road)
}

export function valleyFloor(x, z, pad) {
  if (!pad) return valleyHeight(x, z)
  const blend = smooth(clearing(x - pad.x, z - pad.z), 2, 10)
  return valleyHeight(x, z) * blend - 0.08 * (1 - blend)
}

export function terraGround(x, z, pad) {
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
export function terraSites(f) {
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
export function closestSite(f) {
  const found = f.findings ?? []
  return terraSites(f)
    .filter((p) => !found.includes(p.id))
    .map((p) => ({ ...p, distance: Math.hypot(p.x - f.walk.x, p.z - f.walk.z) }))
    .sort((a, b) => a.distance - b.distance)[0]
}

// Slide along walls and leave the crew within sampling range of the rocks.
// A checkpoint inside a new obstacle must still allow the player to walk out.
export function walkTerra(f, x, z, port) {
  const { walk } = f,
    vehicle = padVehicle(f),
    sites = terraSites(f)
  const solid = (x, z) =>
    (port && blocked(x - port.x, z - port.z, vehicle)) ||
    sites.some((p) => p.kind !== 'grove' && Math.hypot(x - p.x, z - p.z) < 2.8)
  if (!solid(walk.x, walk.z)) {
    if (solid(x, walk.z)) x = walk.x
    if (solid(x, z)) z = walk.z
  }
  return { x, z }
}

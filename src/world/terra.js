import { blocked, portOffset, padVehicle } from './spaceport.js'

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
export function walkTerra(f, x, z) {
  const { walk } = f,
    port = portOffset(f),
    vehicle = padVehicle(f),
    sites = terraSites(f)
  const solid = (x, z) =>
    (port && blocked(x - port.x, z - port.z, vehicle)) ||
    sites.some((p) => p.kind !== 'grove' && Math.hypot(x - p.x, z - p.z) < 2.8)
  if (solid(walk.x, walk.z)) Object.assign(walk, { x, z })
  else {
    if (!solid(x, walk.z)) walk.x = x
    if (!solid(walk.x, z)) walk.z = z
  }
}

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
  if (f.fieldTrip) return sites
  // Vary the local field around a recovered crew with its touchdown longitude.
  const a = f.fieldAngle ?? 0,
    c = Math.cos(a),
    s = Math.sin(a)
  return sites.map((p) => ({ ...p, x: p.x * c - p.z * s, z: p.z * c + p.x * s }))
}
export function closestSite(f) {
  const found = f.findings ?? []
  return terraSites(f)
    .filter((p) => !found.includes(p.id))
    .map((p) => ({ ...p, distance: Math.hypot(p.x - f.walk.x, p.z - f.walk.z) }))
    .sort((a, b) => a.distance - b.distance)[0]
}

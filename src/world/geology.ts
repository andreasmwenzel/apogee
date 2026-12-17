import type { Body } from './system.ts'
import { clamp } from '../flight/orbital-math.ts'

export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const rand = random(615)
const values = Float32Array.from({ length: 65536 }, () => rand())
export function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y)
  x -= i
  y -= j
  x *= x * (3 - 2 * x)
  y *= y * (3 - 2 * y)
  const a = (i + j * 256) & 65535
  return (
    (values[a] * (1 - x) + values[(a + 1) & 65535] * x) * (1 - y) +
    (values[(a + 256) & 65535] * (1 - x) + values[(a + 257) & 65535] * x) * y
  )
}
export function fbm(x: number, y: number, z = 0) {
  let v = 0
  for (let i = 0, a = 0.5; i < 7; i++, a *= 0.5) {
    const layer = Math.floor(z),
      dz = z - layer,
      blend = dz * dz * (3 - 2 * dz)
    const u = x + layer * 67,
      w = y + layer * 111
    v += a * (noise(u, w) * (1 - blend) + noise(u + 67, w + 111) * blend)
    z *= 2.01
    x = x * 2.04 + 81
    y = y * 2.03 - 17
  }
  return v
}

// The painted globe and the local relief use the same two frequency bands.
export function deposit(n: number, m: number) {
  return clamp((n - 0.2) * 1.8 + (m - 0.5) * 0.7)
}

// Rotate into the equirectangular map frame. The texture seam is 45°
// from the opposite meridian (the same .375 origin as sphereUV).
export function geology(b: Body, lon: number, lat: number) {
  const x = Math.sin(lon) * Math.cos(lat),
    y = Math.cos(lon) * Math.cos(lat),
    z = Math.sin(lat)
  const north = y * Math.sin(b.tilt) - z * Math.cos(b.tilt)
  const front = y * Math.cos(b.tilt) + z * Math.sin(b.tilt)
  const u = 13.1 * b.id + 2.6 * (x - front) * Math.SQRT1_2
  const v = -2.8 * north
  const w = 2.6 * (front + x) * Math.SQRT1_2
  return deposit(fbm(u, v, w), fbm(5 * u, 5 * v, 5 * w))
}

export function* surfaceRocks(b: Body, lon: number, lat: number) {
  // One rock per angular cell, keyed by the cell rather than patch centre.
  // Adjacent patches regenerate overlapping cells identically.
  const size = 24
  const east = b.R * Math.max(0.02, Math.cos(lat))
  const row = Math.round((lat * b.R) / size)
  for (let j = row - 10; j <= row + 10; j++) {
    const columns = Math.max(1, Math.round((2 * Math.PI * b.R * Math.cos((j * size) / b.R)) / size))
    const column = Math.round((lon * columns) / (2 * Math.PI))
    for (let i = column - 10; i <= column + 10; i++) {
      const id = ((i % columns) + columns) % columns
      const rng = random(Math.imul(id, 73856093) ^ Math.imul(j, 19349663) ^ (b.id * 871))
      const a = ((i + rng() - 0.5) * 2 * Math.PI) / columns
      const x = (a - lon) * east,
        z = (j + rng() - 0.5) * size - lat * b.R
      if (Math.hypot(a * east, z + lat * b.R) < 55) continue
      const rotation = [rng(), rng() * 6, rng()] as const
      yield { x, z, rotation, r: 0.05 + 0.56 * rng() ** 3 }
    }
  }
}

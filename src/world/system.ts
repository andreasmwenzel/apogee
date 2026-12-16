import { spinOf } from '../flight/rotation.ts'
import { G0 } from '../flight/orbital-math.ts'

export const planets = (
  [
    // name, terrain, radius (km), surface g, density at surface, atmospheric height (km),
    // circular orbit radius (km), initial phase, parent, palette
    ['Sol', 'Star', 32000, 20, 0, 0, 0, 0, null, ['#ff872a', '#fffbb1']],
    ['Vesper', 'Volcanic plains', 322, 0.62, 0.05, 20, 2200000, 2.5, 0, ['#562933', '#ff9451']],
    ['Terra', 'Ocean world', 600, 1, 1.225, 48, 4350000, 5.3, 0, ['#184782', '#6dbb95']],
    ['Ares', 'Oxide canyons', 454, 0.58, 0.21, 33, 7320000, 1.3, 0, ['#9a3530', '#ffb16d']],
    ['Zephyr', 'Banded gas giant', 2460, 1.42, 0.54, 110, 15600000, 3.8, 0, ['#824f45', '#ffe3a6']],
    ['Nix', 'Frozen ocean', 726, 0.82, 0.35, 40, 24000000, 0.38, 0, ['#34599f', '#96ebf9']],
    ['Selene', 'Cratered highlands', 149, 0.16, 0, 0, 6100, 1, 2, ['#6d7895', '#edf0ff']],
    ['Ember', 'Basalt calderas', 91, 0.1, 0, 0, 12900, 3.1, 2, ['#803728', '#ff9953']],
    ['Frost', 'Glacial rifts', 209, 0.22, 0, 0, 24200, 5.4, 2, ['#4579b7', '#b9ffff']],
    ['Pico', 'Carbon ridges', 82, 0.09, 0, 0, 5200, 0.6, 3, ['#474353', '#c2a899']],
    ['Saffron', 'Sulfur flats', 251, 0.26, 0.03, 12, 12700, 1.8, 4, ['#9e5720', '#fff293']],
    ['Cirrus', 'Ice shelves', 306, 0.32, 0, 0, 25100, 4.7, 4, ['#427791', '#e1fdff']],
    ['Iolet', 'Crystal basins', 115, 0.12, 0, 0, 48200, 2.9, 4, ['#624898', '#f7d0ee']],
    ['Echo', 'Silicate dunes', 161, 0.17, 0, 0, 7800, 2.7, 5, ['#77695b', '#ffe5cd']],
  ] satisfies [
    string,
    string,
    number,
    number,
    number,
    number,
    number,
    number,
    number | null,
    [string, string],
  ][]
).map(([name, terrain, r, g, rho, h, d, phase, parent, colors], id) => ({
  id,
  name,
  terrain,
  r,
  g,
  rho,
  h,
  d,
  phase,
  parent,
  colors,
}))
export type Body = (typeof planets)[number] &
  ReturnType<typeof spinOf> & {
    R: number
    gravity: number
    mu: number
    H: number
    D: number
    full: boolean
    children: Body[]
    rate: number
    soi: number
    epoch?: number
  }
export type Scale = number | 'full'
export function system(scale: Scale = 1, rotation = false, offset = 0) {
  const bodies = planets.map((p): Body => {
    const full = scale === 'full'
    const R = full
      ? ([696340, 6052, 6371, 3389, 69911, 24622, 1737][p.id] ?? p.r * 10) * 1000
      : p.r * 1000 * scale
    const gravity = full ? ([274, 8.87, G0, 3.72, 24.79, 11.15, 1.62][p.id] ?? p.g * G0) : p.g * G0 * scale
    return {
      ...p,
      phase: p.phase + (p.parent === 0 ? offset : 0),
      R,
      gravity,
      mu: gravity * R * R,
      H: full ? (p.h ? (p.id === 2 ? 100000 : p.h * 2500) : 0) : p.h * 1000 * scale,
      D: full
        ? ([0, 108200000, 149600000, 227900000, 778500000, 4495100000, 384400, 680000, 970000][p.id] ??
            p.d * 38) * 1000
        : p.d * 1000 * scale,
      full,
      children: [],
      rate: 0,
      soi: Infinity,
      tilt: 0,
      spin: 0,
      wy: 0,
      wz: 0,
    }
  })
  for (const b of bodies.slice(1)) {
    if (b.parent == null) continue
    const parent = bodies[b.parent]
    parent.children.push(b)
    b.rate = Math.sqrt(parent.mu / b.D ** 3)
    b.soi = b.D * (b.mu / parent.mu) ** 0.4
  }
  for (const b of bodies) Object.assign(b, spinOf(b, rotation))
  return bodies
}

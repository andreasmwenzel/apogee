import type { MapContext } from '../map/types.ts'
import { required } from '../required.ts'
import type { Body } from '../world/system.ts'
import { clamp, tau } from '../flight/sim.ts'

const textures = new Map<string, HTMLCanvasElement>()
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const rand = random(615)
const values = Float32Array.from({ length: 65536 }, () => rand())
function noise(x: number, y: number) {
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
function fbm(x: number, y: number, z = 0) {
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
const rgb = (s: string) => required(s.slice(1).match(/../g)).map((x) => parseInt(x, 16))
const mix = (a: number[], b: number[], f: number) => a.map((v, i: number) => v + (b[i] - v) * f)
export const surface = (b: Body) => globe(b, 512, true)
const images = new Map<number, string>()
export function planetImage(b: Body) {
  if (!images.has(b.id)) images.set(b.id, globe(b, 128).toDataURL())
  return images.get(b.id)
}

export function globe(b: Body, size = 256, flat = false) {
  const key = b.id + '-' + size + '-' + flat
  const cached = textures.get(key)
  if (cached) return cached
  const c = document.createElement('canvas')
  c.width = flat ? size * 2 : size
  c.height = size
  const g = required(c.getContext('2d')),
    img = g.createImageData(c.width, size)
  const [dark, bright] = b.colors.map(rgb),
    r = random(136 + b.id)
  for (let i = 0; i < c.width * size; i++) {
    const x = (((i % c.width) + 0.5) * 2) / c.width - 1,
      y = ((Math.floor(i / c.width) + 0.5) * 2) / size - 1
    if (!flat && x * x + y * y > 1) continue
    const z = flat ? 1 : Math.sqrt(1 - x * x - y * y)
    // Sample a continuous 3D field on the sphere. Noise evaluated in
    // longitude/latitude pinches into spokes at the poles and has a seam.
    const lat = flat ? (y * Math.PI) / 2 : Math.asin(y)
    const u = 13.1 * b.id + 2.6 * (flat ? Math.sin(x * Math.PI) * Math.cos(lat) : x)
    const v = 2.8 * Math.sin(lat),
      w = 2.6 * (flat ? Math.cos(x * Math.PI) * Math.cos(lat) : z)
    const n = fbm(u, v, w),
      m = fbm(5 * u, 5 * v, 5 * w)
    let color = mix(dark, bright, clamp((n - 0.2) * 1.8 + (m - 0.5) * 0.7))
    if (b.id === 2) {
      const d = n + 0.16 * (m - 0.5)
      color =
        d > 0.526
          ? mix([44, 126, 92], [221, 196, 135], clamp((m - 0.31) * 2))
          : mix([18, 60, 152], [46, 202, 224], clamp((d - 0.38) * 6.7))
      const clouds = fbm(u * 1.7 + 3 * n, v * 3.3 + n * 2, w * 1.7)
      color = mix(color, [244, 253, 255], clamp((clouds - 0.53) * 5 + clamp((Math.abs(y) - 0.85) * 9)))
    }
    if (b.id === 4) color = mix(dark, bright, noise(u * 0.32, v * 6 + n * 1.8) * 0.8 + 0.2 * m)
    if ([1, 7].includes(b.id) && Math.abs(n - 0.51) < 0.012) color = [255, 152, 43]
    if ([5, 8, 11, 12].includes(b.id) && Math.abs(n - 0.46) < 0.015) color = mix(color, bright, 0.8)
    const lit = flat ? 0.93 : b.id ? 0.15 + 0.93 * Math.sqrt(clamp(0.62 * x - 0.44 * y + 0.61 * z)) : 1.22
    const edge = Math.pow(1 - z, 3) * (b.H ? 0.95 : 0.24)
    for (let k = 0; k < 3; k++)
      img.data[i * 4 + k] = color[k] * lit + edge * [106, 174, 250][k] + [2, 5, 16][k]
    img.data[i * 4 + 3] = 255
  }
  g.putImageData(img, 0, 0)
  g.globalCompositeOperation = 'source-atop'
  if (!b.H && b.id) {
    // Uniform area in latitude, compensating for longitude compression.
    for (let i = 0; i < (flat ? 620 : 170); i++) {
      const x = r() * c.width,
        lat = Math.asin(2 * r() - 1),
        y = (flat ? 0.5 + lat / Math.PI : 0.5 + 0.5 * Math.sin(lat)) * size,
        w = (0.001 + 0.032 * r() ** 6) * size
      if (flat && (y < 2 * w || y > size - 2 * w)) continue
      const stretch = flat ? 1 / Math.cos(lat) : 1
      g.save()
      g.translate(x, y)
      g.scale(stretch, 1)
      const grad = g.createRadialGradient(w * 0.26, -w * 0.26, w * 0.1, 0, 0, w)
      grad.addColorStop(0, '#080f3340')
      grad.addColorStop(0.68, '#17234528')
      grad.addColorStop(0.81, '#fff5ec44')
      grad.addColorStop(1, '#9692a100')
      g.fillStyle = grad
      g.fillRect(-w, -w, 2 * w, 2 * w)
      if (flat && (x < w * stretch || x > c.width - w * stretch)) {
        g.translate(((x < c.width / 2 ? 1 : -1) * c.width) / stretch, 0)
        g.fillRect(-w, -w, 2 * w, 2 * w)
      }
      g.restore()
    }
  }
  textures.set(key, c)
  return c
}
export function halo(g: MapContext, b: Body, x: number, y: number, r: number) {
  const halo = g.createRadialGradient(x, y, r * 0.95, x, y, r * (b.id ? 1.21 : 2.25))
  halo.addColorStop(0, b.id === 0 ? '#ffb44dce' : b.id === 2 ? '#60baffdd' : b.colors[1] + '62')
  halo.addColorStop(1, b.colors[0] + '00')
  g.fillStyle = halo
  g.fillRect(x - 2.3 * r, y - 2.3 * r, 4.6 * r, 4.6 * r)
}
export function planet(g: MapContext, b: Body, x: number, y: number, r: number) {
  halo(g, b, x, y, r)
  g.save()
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  g.clip()
  const overscan = r > 190 ? 1.007 : 1.015
  g.drawImage(
    globe(b, r > 190 ? 768 : r > 40 ? 256 : 96),
    x - r * overscan,
    y - r * overscan,
    2 * r * overscan,
    2 * r * overscan,
  )
  g.restore()
}
const stars = Array.from({ length: 1400 }, () => [rand(), rand(), rand(), rand()])
export function space(g: MapContext, w: number, h: number, t = 0, drawStars = true) {
  const bg = g.createLinearGradient(0, 0, w * 0.4, h)
  bg.addColorStop(0, '#040914')
  bg.addColorStop(0.65, '#101d39')
  bg.addColorStop(1, '#080d20')
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  if (!drawStars) return
  for (const [x, y, s, a] of stars) {
    g.fillStyle = 'rgba(206,226,255,' + (0.21 + a * 0.72) + ')'
    g.fillRect((x * w + t * s + w) % w, y * h, 0.45 + s * s * 1.26, 0.45 + s * s * 1.26)
  }
}
export const terra = typeof Image === 'undefined' ? null : new Image()
if (terra) terra.src = '/terra.png'
export const atlas = typeof Image === 'undefined' ? null : new Image()
if (atlas) atlas.src = '/terrain.png'
export function terrainTile(id: number) {
  if ([1, 7].includes(id)) return 1
  if ([8, 5, 11, 12].includes(id)) return 2
  if ([3, 10, 13].includes(id)) return 3
  return 0
}
export function landscape(g: CanvasRenderingContext2D, b: Body, w: number, h: number, pad = true) {
  const tile = terrainTile(b.id)
  if (atlas?.naturalWidth) {
    const width = Math.max(w, h * 1.42),
      tw = atlas.width / 2,
      th = atlas.height / 2
    g.drawImage(
      atlas,
      tw * (tile % 2) + 2,
      Math.floor(tile / 2) * th + 2,
      tw - 4,
      th - 4,
      (w - width) / 2,
      0,
      width,
      h,
    )
    if (b.id >= 9) {
      const atmosphere = g.createLinearGradient(0, 0, 0, h * 0.9)
      atmosphere.addColorStop(0, b.colors[0] + '45')
      atmosphere.addColorStop(0.53, b.colors[1] + '47')
      atmosphere.addColorStop(1, b.colors[0] + '45')
      g.fillStyle = atmosphere
      g.fillRect(0, 0, w, h)
    }
  }
  if (!pad) return
  const x = w / 2,
    y = h * 0.833,
    L = Math.max(w * 0.18, h * 0.21)
  const metal = g.createLinearGradient(0, y, 0, y + 50)
  ;['#acbdc7', '#384657', '#111c2b', '#414e62', '#18202f'].forEach((c, i) => metal.addColorStop(i / 4, c))
  g.fillStyle = '#0e1521'
  g.fillRect(x - L * 0.89, y, L * 1.78, h * 0.19)
  g.fillStyle = metal
  g.fillRect(x - L, y, L * 2, 50)
  for (let i = 0; i < 20; i++) {
    const left = x - L + (i * L) / 10
    g.fillStyle = '#070d1d'
    g.fillRect(left, y + 10, 3, 39)
    g.fillRect(left + 5, y + 14, L * 0.07, 11)
    if (i % 3 === 0) {
      g.fillStyle = '#ffb855'
      g.shadowColor = '#ff9800'
      g.shadowBlur = 9
      g.fillRect(left + 6, y + 16, 9, 4)
      g.shadowBlur = 0
    }
  }
}

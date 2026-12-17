import type { MapRenderer, MapContext, BodyMarker } from './types.ts'
import type { PerspectiveCamera, Vector3Like } from 'three'
import type { Body } from '../world/system.ts'
import { required } from '../required.ts'
// Canvas fallback for machines without WebGL 2. Use the same perspective
// camera, geographic frame and solar direction as the GPU renderer.
import { Matrix3, Vector3 } from 'three'
import { geographicMatrix } from '../render/planet-light.ts'
import { direction } from '../world/ephemeris.ts'
import { tau } from '../flight/sim.ts'
import { globe, planet, random, terra } from '../render/worlds.ts'

const textures = new Map<number | string, ImageData>()
function pixels(body: Body) {
  const hasAtlas = body.id === 2 && terra?.naturalWidth
  const key = hasAtlas ? 'terra' : body.id
  if (!textures.has(key)) {
    let c
    if (hasAtlas) {
      c = document.createElement('canvas')
      c.width = 1024
      c.height = 512
      required(c.getContext('2d')).drawImage(required(terra), 0, 0, c.width, c.height)
    } else c = globe(body, 256, true)
    textures.set(key, required(c.getContext('2d')).getImageData(0, 0, c.width, c.height))
  }
  return required(textures.get(key))
}

let tile: HTMLCanvasElement | undefined
function drawBody(
  g: MapContext,
  camera: PerspectiveCamera,
  node: BodyMarker,
  t: number,
  points: Vector3Like[],
  w: number,
  h: number,
) {
  const { body, r, x, y, radius, center } = node
  if (r < 3 || !body.id) return planet(g, body, x, y, r)
  // Cast rays in camera space, using the body's radius as the length unit.
  const c = center.clone().applyMatrix4(camera.matrixWorldInverse).divideScalar(radius)
  const q = c.lengthSq() - 1
  if (q <= 0) return
  const rotation = new Matrix3().setFromMatrix4(camera.matrixWorld)
  const m = geographicMatrix(body, t).multiply(rotation).elements
  const sun = new Vector3().copy(direction(points[body.id], points[0])).applyMatrix3(rotation.transpose())
  const tex = pixels(body)
  const proj = camera.projectionMatrix.elements
  const focal = (w * proj[0]) / 2,
    cx = ((1 - proj[8]) * w) / 2,
    cy = ((1 + proj[9]) * h) / 2
  // Bound the cost on high-DPI displays while keeping the limb in perspective.
  const extent = 1.5 * r
  const left = Math.max(0, Math.floor(x - extent)),
    top = Math.max(0, Math.floor(y - extent))
  const width = Math.min(w, Math.ceil(x + extent)) - left,
    height = Math.min(h, Math.ceil(y + extent)) - top
  if (width <= 0 || height <= 0) return
  const scale = Math.max(1, Math.max(width, height) / 448)
  const nx = Math.ceil(width / scale),
    ny = Math.ceil(height / scale)
  tile ??= document.createElement('canvas')
  if (tile.width !== nx || tile.height !== ny) {
    tile.width = nx
    tile.height = ny
  }
  const ctx = required(tile.getContext('2d'))
  const image = ctx.createImageData(nx, ny),
    data = image.data
  for (let j = 0; j < ny; j++) {
    const dy = (cy - top - ((j + 0.5) * height) / ny) / focal
    for (let i = 0; i < nx; i++) {
      const dx = (left + ((i + 0.5) * width) / nx - cx) / focal
      const a = 1 + dx * dx + dy * dy,
        b = c.x * dx + c.y * dy - c.z
      const det = b * b - a * q
      if (det < 0 || b <= 0) continue
      const d = (b - Math.sqrt(det)) / a
      const X = dx * d - c.x,
        Y = dy * d - c.y,
        Z = -d - c.z
      const u = Math.atan2(m[0] * X + m[3] * Y + m[6] * Z, m[1] * X + m[4] * Y + m[7] * Z) / tau + 1.375
      const v = 0.5 + Math.asin(Math.min(1, Math.max(-1, m[2] * X + m[5] * Y + m[8] * Z))) / Math.PI
      const k =
        4 *
        (Math.floor((u % 1) * tex.width) + Math.min(tex.height - 1, Math.floor(v * tex.height)) * tex.width)
      const light = Math.sqrt(Math.max(0, X * sun.x + Y * sun.y + Z * sun.z))
      const p = (j * nx + i) * 4
      data[p] = tex.data[k] * (0.06 + light)
      data[p + 1] = tex.data[k + 1] * (0.085 + light)
      data[p + 2] = tex.data[k + 2] * (0.15 + light)
      data[p + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  g.drawImage(tile, left, top, width, height)
}

const rng = random(517)
let stars: Vector3[] | undefined
export const softwareMap: MapRenderer = (
  g,
  camera,
  nodes,
  orbits,
  trajectory,
  preview,
  w,
  h,
  t,
  s,
  points,
) => {
  if (s.showStars !== false) {
    stars ??= Array.from({ length: 6400 }, () =>
      new Vector3().setFromSphericalCoords(100, Math.acos(2 * rng() - 1), rng() * tau),
    )
    const v = new Vector3()
    g.fillStyle = '#b0d5ffad'
    for (const star of stars) {
      v.copy(star).add(camera.position).project(camera)
      if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1)
        g.fillRect(((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2, 1.3, 1.3)
    }
  }
  function stroke(vertices: (Vector3 | null)[], color: string) {
    g.strokeStyle = color
    g.lineWidth = 1
    g.beginPath()
    let connect = false
    for (const vertex of vertices) {
      const v = vertex?.clone().project(camera)
      if (!v || Math.abs(v.z) > 1) {
        connect = false
        continue
      }
      const x = ((1 + v.x) * w) / 2,
        y = ((1 - v.y) * h) / 2
      if (connect) g.lineTo(x, y)
      else g.moveTo(x, y)
      connect = true
    }
    g.stroke()
  }
  for (const { center, radius, arc, selected, traffic } of orbits) {
    const color = traffic ? (selected ? '#80ffdfcf' : '#71c9cb36') : selected ? '#e0cb9c88' : '#89aacf50'
    let vertices = arc
    if (!vertices && center && radius !== undefined) {
      vertices = Array.from({ length: 193 }, (_, i) => {
        const a = (i * tau) / 192
        return new Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0).add(center)
      })
    }
    if (!vertices) continue
    stroke(vertices, traffic === 'pilot' ? (selected ? '#53ffad' : '#53ffadad') : color)
  }
  for (const node of [...nodes].reverse()) drawBody(g, camera, node, t, points, w, h)
  stroke(trajectory, '#69edfc')
  g.setLineDash([7, 5])
  stroke(preview, '#ffcb61')
  g.setLineDash([])
}

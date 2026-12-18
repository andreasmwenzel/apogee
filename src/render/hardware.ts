import { legRadius } from '../flight/landing.ts'
import type { Paint } from './palette.ts'
import type { Body } from '../world/system.ts'
import * as T from 'three'
import { geology, surfaceRocks } from '../world/geology.ts'
import { elevation } from '../world/surface.ts'
import { random } from './worlds.ts'

const up = new T.Vector3(0, 1, 0)
function piece(
  g: T.Object3D,
  geometry: T.BufferGeometry,
  color: T.ColorRepresentation,
  x: number,
  y: number,
  z: number,
) {
  const o = new T.Mesh(geometry, new T.MeshPhongMaterial({ color, shininess: 24 }))
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  g.add(o)
  return o
}
function strut(g: T.Object3D, a: number[], b: number[], width: number, color: T.ColorRepresentation) {
  const p = new T.Vector3(...a),
    q = new T.Vector3(...b),
    center = p.clone().lerp(q, 0.5)
  const o = piece(g, new T.CylinderGeometry(width, width, p.distanceTo(q), 10), color, ...center.toArray())
  o.quaternion.setFromUnitVectors(up, q.sub(p).normalize())
}
export function legs(paint: Paint, body: T.Object3D, offset: (x: number, z: number) => number = () => 0) {
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2,
      x = Math.sin(angle),
      z = Math.cos(angle)
    const correction = offset(x * legRadius, z * legRadius)
    const foot: [number, number, number] = [legRadius * x, 0.035 + correction, legRadius * z]
    strut(body, [x, 2.25, z], foot, 0.068, 0xc4d5e4)
    strut(body, [x, 1, z], foot, 0.045, 0x324354)
    strut(
      body,
      [x * 1.5, 1.41 + 0.37 * correction, z * 1.5],
      [x * 1.93, 0.69 + 0.71 * correction, z * 1.93],
      0.092,
      paint.primary,
    )
    piece(body, new T.CylinderGeometry(0.2, 0.33, 0.1, 16), 0x344154, ...foot)
  }
}
export function parachute(color: string) {
  const g = new T.Group()
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10
    const panel = piece(
      g,
      new T.SphereGeometry(6, 6, 16, a, Math.PI / 10, 0.07, Math.PI * 0.43),
      i % 4 < 2 ? color : 0xfff3dd,
      0,
      9,
      0,
    )
    panel.scale.y = 0.64
    panel.material.side = T.DoubleSide
    strut(g, [0, 0, 0], [-5.99 * Math.cos(a), 9.18, 5.99 * Math.sin(a)], 0.014, 0xfffaf5)
  }
  return Object.assign(g, { color })
}

// Snap to a body-fixed grid. Rebuilding after a reload or from a
// different flight must give the same neighbourhood at the same point.
export function landscapePatch(b: Body, m: { lon: number; lat: number }, scale: number, close: boolean) {
  const g = new T.Group(),
    radius = 1200,
    count = 128
  const spacing = close ? 48 : 480
  const lat = (Math.round((m.lat * b.R) / spacing) * spacing) / b.R
  const east = b.R * Math.max(0.02, Math.cos(lat))
  const lon = (Math.round((m.lon * east) / spacing) * spacing) / east
  const surface = (x: number, z: number) => elevation(b, lon + x / east, lat + z / b.R)
  const base = geology(b, lon, lat)
  const dark = new T.Color(b.colors[0]),
    bright = new T.Color(b.colors[1])
  const geometry = new T.PlaneGeometry(2, 2, count, count).rotateX(-Math.PI / 2)
  const pos = geometry.attributes.position
  const colors = []
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i),
      v = pos.getZ(i)
    const x = u * (65 + u * u * (radius - 65)),
      z = v * (65 + v * v * (radius - 65))
    const h = surface(x, z) - (x * x + z * z) / (2 * b.R)
    pos.setXYZ(i, x * scale, h * scale, z * scale)
    const px = x + lon * east,
      pz = z + lat * b.R
    const tone =
      0.12 +
      0.62 * base +
      0.08 * Math.sin(0.53 * px + pz) * Math.sin(0.62 * pz) +
      0.09 * Math.sin(0.034 * px + 0.042 * pz)
    const color = dark.clone().lerp(bright, tone)
    colors.push(color.r, color.g, color.b, 1 - T.MathUtils.smoothstep(Math.hypot(x, z), 700, radius))
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  geometry.computeVertexNormals()
  // Repeat a fine layer of regolith in metric surface coordinates. UVs on
  // the non-uniform grid would stretch detail along the distant slopes.
  const grain = random(481 + b.id)
  const pixels = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < pixels.length; i += 4) {
    const v = 164 + grain() * 88
    pixels.set([v, v, v, 255], i)
  }
  const dust = new T.DataTexture(pixels, 256, 256)
  dust.wrapS = dust.wrapT = T.RepeatWrapping
  dust.generateMipmaps = true
  dust.magFilter = T.LinearFilter
  dust.minFilter = T.LinearMipMapLinearFilter
  dust.needsUpdate = true
  for (let i = 0; i < pos.count; i++)
    geometry.attributes.uv.setXY(
      i,
      (pos.getX(i) + ((lon * east * scale) % 4)) / 4,
      (pos.getZ(i) + ((lat * b.R * scale) % 4)) / 4,
    )
  const plane = new T.Mesh(
    geometry,
    new T.MeshLambertMaterial({ vertexColors: true, transparent: true, map: dust }),
  )
  plane.receiveShadow = true
  g.add(plane)
  const rocks = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ color: b.colors[0], transparent: true, flatShading: true }),
    21 * 21,
  )
  const transform = new T.Object3D()
  rocks.count = 0
  for (const { x, z, r, rotation } of surfaceRocks(b, lon, lat)) {
    transform.position.set(x * scale, (surface(x, z) - (x * x + z * z) / (2 * b.R)) * scale, z * scale)
    transform.rotation.set(...rotation)
    transform.scale.set(r * 1.4, r * 0.68, r)
    transform.updateMatrix()
    rocks.setMatrixAt(rocks.count++, transform.matrix)
  }
  rocks.castShadow = rocks.receiveShadow = true
  g.add(rocks)
  return Object.assign(g, { lon, lat, close, spacing, east })
}

export function surveyMarker() {
  const root = new T.Group()
  const stone = piece(root, new T.DodecahedronGeometry(0.52, 0), 0xc19778, 0, 0.27, 0)
  stone.scale.set(1.5, 0.9, 0.87)
  for (let i = 0; i < 5; i++) {
    const a = i * 2.38
    piece(
      root,
      new T.DodecahedronGeometry(0.17 + 0.02 * i, 0),
      0x9c806e,
      Math.cos(a) * 0.73,
      0.11,
      Math.sin(a) * 0.8,
    )
  }
  const signal = new T.MeshBasicMaterial({ color: 0x6affd3 })
  const halo = new T.Mesh(new T.RingGeometry(1.53, 1.62, 64), signal)
  halo.rotation.x = -Math.PI / 2
  halo.position.y = 0.05
  const diamond = new T.Mesh(new T.OctahedronGeometry(0.22), signal)
  diamond.position.y = 1.42
  root.add(halo, diamond)
  return { root, stone, diamond }
}

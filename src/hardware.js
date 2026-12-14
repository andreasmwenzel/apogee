import * as T from 'three'
import { elevation } from './surface.js'
import { random } from './worlds.js'

const up = new T.Vector3(0, 1, 0)
function piece(g, geometry, color, x, y, z) {
  const o = new T.Mesh(geometry, new T.MeshPhongMaterial({ color, shininess: 24 }))
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  g.add(o)
  return o
}
function strut(g, a, b, width, color) {
  const p = new T.Vector3(...a),
    q = new T.Vector3(...b),
    center = p.clone().lerp(q, 0.5)
  const o = piece(g, new T.CylinderGeometry(width, width, p.distanceTo(q), 10), color, ...center.toArray())
  o.quaternion.setFromUnitVectors(up, q.sub(p).normalize())
}
export function legs(body, offset = () => 0) {
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2,
      x = Math.sin(angle),
      z = Math.cos(angle)
    const correction = offset(x * 2.32, z * 2.32)
    const foot = [2.32 * x, 0.035 + correction, 2.32 * z]
    strut(body, [x, 2.25, z], foot, 0.068, 0xc4d5e4)
    strut(body, [x, 1, z], foot, 0.045, 0x324354)
    strut(
      body,
      [x * 1.5, 1.41 + 0.37 * correction, z * 1.5],
      [x * 1.93, 0.69 + 0.71 * correction, z * 1.93],
      0.092,
      0xef8026,
    )
    piece(body, new T.CylinderGeometry(0.2, 0.33, 0.1, 16), 0x344154, ...foot)
  }
}
export function parachute() {
  const g = new T.Group()
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10
    const panel = piece(
      g,
      new T.SphereGeometry(6, 6, 16, a, Math.PI / 10, 0.07, Math.PI * 0.43),
      i % 4 < 2 ? 0xff581c : 0xfff3dd,
      0,
      9,
      0,
    )
    panel.scale.y = 0.64
    panel.material.side = T.DoubleSide
    strut(g, [0, 0, 0], [-5.99 * Math.cos(a), 9.18, 5.99 * Math.sin(a)], 0.014, 0xfffaf5)
  }
  return g
}

export function astronaut() {
  const g = new T.Group(),
    white = 0xf1f3ee,
    ink = 0x253348
  const box = (root, x, y, z, w, h, d, color) => piece(root, new T.BoxGeometry(w, h, d), color, x, y, z)
  box(g, 0, 0.72, 0, 0.41, 0.49, 0.31, white)
  box(g, 0, 0.77, -0.21, 0.37, 0.53, 0.18, 0x788898)
  box(g, 0, 0.79, 0.17, 0.25, 0.17, 0.04, ink)
  box(g, 0, 0.8, 0.204, 0.15, 0.047, 0.02, 0x95eaff)
  piece(g, new T.SphereGeometry(0.254, 32, 20), white, 0, 1.13, 0)
  const visor = piece(g, new T.SphereGeometry(0.225, 32, 18), 0xac6221, 0, 1.14, 0.082)
  visor.scale.y = 0.78
  visor.material.shininess = 90
  for (const side of [-1, 1]) {
    const leg = new T.Group()
    leg.position.set(side * 0.108, 0.51, 0)
    box(leg, 0, -0.22, 0, 0.18, 0.44, 0.23, white)
    box(leg, 0, -0.24, 0, 0.186, 0.063, 0.24, ink)
    box(leg, 0, -0.45, 0.035, 0.195, 0.12, 0.31, ink)
    g.add(leg)
    const arm = box(g, side * 0.28, 0.73, 0, 0.135, 0.41, 0.2, white)
    arm.rotation.z = side * 0.18
    box(g, side * 0.274, 0.8, 0, 0.148, 0.075, 0.213, 0xff6122)
    box(g, side * 0.31, 0.503, 0.02, 0.145, 0.135, 0.18, ink)
    leg.name = 'boot' + side
  }
  return g
}

export function landscapePatch(b, m, scale) {
  const g = new T.Group(),
    radius = 1200,
    count = 128
  const lon = m.angle,
    lat = m.latitude
  const surface = (x, z) => elevation(b, lon + x / (b.R * Math.max(0.02, Math.cos(lat))), lat + z / b.R)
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
    const tone =
      0.26 + 0.08 * Math.sin(0.53 * x + z) * Math.sin(0.62 * z) + 0.09 * Math.sin(0.034 * x + 0.042 * z)
    const color = new T.Color(b.colors[0]).lerp(new T.Color(b.colors[1]), tone)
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
  for (let i = 0; i < pos.count; i++) geometry.attributes.uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4)
  const plane = new T.Mesh(
    geometry,
    new T.MeshLambertMaterial({ vertexColors: true, transparent: true, map: dust }),
  )
  plane.receiveShadow = true
  g.add(plane)
  const rng = random(b.id * 871)
  const rocks = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ color: b.colors[0], transparent: true, flatShading: true }),
    420,
  )
  const transform = new T.Object3D()
  for (let i = 0; i < rocks.count; i++) {
    const a = rng() * Math.PI * 2,
      r = 9 + Math.pow(rng(), 2) * 310,
      x = r * Math.cos(a),
      z = r * Math.sin(a)
    transform.position.set(x * scale, (surface(x, z) - (x * x + z * z) / (2 * b.R)) * scale, z * scale)
    transform.rotation.set(rng(), rng() * 6, rng())
    const size = (0.01 + r * 0.004) * (0.4 + rng())
    transform.scale.set(size * 1.4, size * 0.68, size)
    transform.updateMatrix()
    rocks.setMatrixAt(i, transform.matrix)
  }
  rocks.castShadow = rocks.receiveShadow = true
  g.add(rocks)
  g.userData = { lon, lat }
  return g
}

export function orbitalStation() {
  const g = new T.Group()
  const white = 0xf3eee4,
    ink = 0x26354b,
    grey = 0x839bad
  const box = (x, y, z, w, h, d, color) => piece(g, new T.BoxGeometry(w, h, d), color, x, y, z)
  const tube = (y, r, h, color) => piece(g, new T.CylinderGeometry(r, r, h, 32), color, 0, y, 0)
  tube(0.45, 1.14, 4, white)
  for (const y of [-1.34, 1.25, 2.2]) tube(y, 1.17, 0.21, ink)
  tube(-1.86, 0.69, 0.75, grey)
  tube(-2.38, 0.52, 0.4, ink)
  tube(-2.67, 0.59, 0.21, 0xffad48)
  tube(2.65, 0.85, 0.4, grey)
  box(0, 0.3, 0, 15, 0.44, 0.44, grey)
  for (const side of [-1, 1]) {
    const hab = tube(0.3, 0.71, 2.6, white)
    hab.rotation.z = Math.PI / 2
    hab.position.x = side * 2.4
    box(side * 4.8, 0.3, 0, 0.5, 0.74, 0.7, ink)
    for (const dir of [-1, 1]) {
      const x = side * 7.7,
        y = 0.3 + dir * 2.67
      box(x, y, 0, 5.18, 4.6, 0.095, grey)
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          box(x + i * 1.02, y + j * 0.9, 0.065, 0.98, 0.86, 0.08, (i + j) % 2 ? 0x19437c : 0x244c93)
        }
    }
    strut(g, [0, 2, 0], [side * 5.8, 0.3, 0], 0.062, grey)
  }
  return g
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

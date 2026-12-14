import * as T from 'three'
import { elevation } from '../world/surface.js'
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
  const root = new T.Group()
  const white = 0xf5f6ef,
    slate = 0x53637a,
    ink = 0x17263e,
    orange = 0xff661e
  const box = (parent, x, y, z, w, h, d, color) => piece(parent, new T.BoxGeometry(w, h, d), color, x, y, z)
  const fit = (parent, x, y, z, w, h, d, color) => {
    const mesh = piece(parent, new T.SphereGeometry(1, 20, 14), color, x, y, z)
    mesh.scale.set(w, h, d)
    return mesh
  }
  const ring = (parent, y, radius, height, color) =>
    piece(parent, new T.CylinderGeometry(radius, radius, height, 24), color, 0, y, 0)
  const suit = new T.Group()
  root.add(suit)
  fit(suit, 0, 0.69, 0, 0.24, 0.135, 0.18, ink)
  fit(suit, 0, 0.91, 0, 0.255, 0.3, 0.196, white)
  ring(suit, 1.115, 0.215, 0.062, ink)
  ring(suit, 1.14, 0.217, 0.028, orange)
  // Life support pack with oxygen bottles, a folded antenna and a reflective stripe.
  box(suit, 0, 0.915, -0.225, 0.36, 0.5, 0.19, slate)
  box(suit, 0, 0.94, -0.329, 0.32, 0.39, 0.038, white)
  box(suit, 0, 0.965, -0.352, 0.32, 0.08, 0.015, orange)
  box(suit, 0.13, 1.246, -0.236, 0.019, 0.24, 0.016, ink)
  box(suit, 0, 0.966, 0.195, 0.29, 0.162, 0.051, ink)
  box(suit, 0, 0.98, 0.223, 0.19, 0.057, 0.007, 0x91ecff)
  for (const x of [-0.09, 0, 0.09]) box(suit, x, 0.916, 0.223, 0.054, 0.018, 0.009, orange)
  fit(suit, 0, 1.355, 0, 0.285, 0.277, 0.264, white)
  fit(suit, 0, 1.347, 0.093, 0.28, 0.222, 0.227, ink)
  const visor = fit(suit, 0, 1.35, 0.109, 0.259, 0.199, 0.225, 0xe79027)
  visor.material.shininess = 82
  visor.material.specular.setHex(0xffdfae)
  const glint = fit(suit, -0.099, 1.448, 0.284, 0.072, 0.011, 0.013, 0xffedd1)
  glint.rotation.z = 0.26
  const limbs = []
  for (const side of [-1, 1]) {
    fit(suit, side * 0.277, 1.328, -0.026, 0.031, 0.108, 0.101, slate)
    fit(suit, side * 0.176, 0.913, -0.246, 0.055, 0.205, 0.091, white)
    const thigh = new T.Group(),
      calf = new T.Group(),
      arm = new T.Group()
    thigh.position.set(side * 0.124, 0.647, 0)
    calf.position.y = -0.274
    arm.position.set(side * 0.295, 1.037, 0)
    suit.add(thigh, arm)
    thigh.add(calf)
    fit(thigh, 0, -0.124, 0, 0.116, 0.199, 0.125, white)
    ring(thigh, -0.168, 0.124, 0.042, orange)
    fit(calf, 0, -0.032, 0, 0.108, 0.112, 0.121, slate)
    fit(calf, 0, -0.165, 0, 0.112, 0.143, 0.12, white)
    fit(calf, 0, -0.292, 0.042, 0.116, 0.076, 0.158, ink)
    box(calf, 0, -0.35, 0.045, 0.22, 0.044, 0.28, slate)
    fit(arm, 0, -0.063, 0, 0.107, 0.152, 0.124, white)
    ring(arm, -0.093, 0.108, 0.057, orange)
    fit(arm, 0, -0.21, 0, 0.085, 0.076, 0.086, ink)
    fit(arm, 0, -0.292, 0.036, 0.093, 0.121, 0.098, white)
    fit(arm, 0, -0.426, 0.101, 0.083, 0.084, 0.085, ink)
    arm.rotation.z = side * 0.155
    limbs.push({ side, arm, thigh, calf })
  }
  let lastPace = 0,
    stride = 0
  function walk(pace, heading, ease) {
    const walking = pace !== lastPace
    lastPace = pace
    stride += ((walking ? 1 : 0) - stride) * ease
    const turn = heading - root.rotation.y
    root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease
    suit.position.y = 0.036 * stride * Math.cos(2 * pace) - 0.036 * stride
    suit.rotation.y = 0.075 * stride * Math.sin(pace)
    suit.rotation.x = 0.082 * stride
    for (const { side, arm, thigh, calf } of limbs) {
      const swing = side * stride * Math.sin(pace)
      arm.rotation.x = 0.44 * swing - 0.14
      thigh.rotation.x = -0.53 * swing - 0.17 * stride
      calf.rotation.x = 0.52 * stride * Math.max(0, side * Math.cos(pace))
    }
  }
  return { root, walk }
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

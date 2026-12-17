import type { Paint } from '../render/palette.ts'
import { required } from '../required.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '../render/worlds.ts'

type Finish = number | string | T.Material
const tau = Math.PI * 2
const ivory = 0xeeeae1,
  titanium = 0x828b93,
  basalt = 0x232d3b,
  silver = 0xc5cbd1,
  gold = 0xc88731

function texture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(required(c.getContext('2d')))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

function hull(paint: Paint) {
  return texture(1024, 512, (g) => {
    g.fillStyle = '#e9e7e2'
    g.fillRect(0, 0, 1024, 512)
    const rng = random(80)
    for (let i = 0; i < 16; i++) {
      for (const [y, h] of [
        [0, 54],
        [54, 315],
        [369, 56],
        [425, 87],
      ]) {
        const x = i * 64
        g.strokeStyle = '#93999c'
        g.lineWidth = 1.4
        g.strokeRect(x + 1, y + 1, 62, h - 2)
        g.fillStyle = 'rgba(34,42,53,' + rng() * 0.1 + ')'
        g.fillRect(x + 1, y + 1, 62, h - 2)
        g.fillStyle = '#888480'
        for (const a of [6, 54]) for (const b of [6, h - 8]) g.fillRect(x + a, y + b, 2, 2)
      }
      g.fillStyle = paint.primary
      g.fillRect(i * 64, 380, 64, 34)
      g.fillStyle = '#182b3d'
      if (i % 2) for (let k = 0; k < 5; k++) g.fillRect(i * 64 + 8, 440 + k * 8, 48, 4)
    }
    for (const x of [256, 768]) {
      g.save()
      g.translate(x, 210)
      g.rotate(-Math.PI / 2)
      g.fillStyle = '#e9e8e5'
      g.fillRect(-144, -35, 288, 70)
      g.fillStyle = '#17283d'
      g.font = 'bold 48px sans-serif'
      g.fillText('APOGEE', -71, 17)
      g.fillStyle = paint.primary
      g.beginPath()
      g.moveTo(-137, 19)
      g.lineTo(-109, -25)
      g.lineTo(-83, 19)
      g.lineTo(-109, 8)
      g.fill()
      g.restore()
    }
  })
}

function solarCells() {
  return texture(512, 512, (g) => {
    const rng = random(382)
    g.fillStyle = '#c2cfeb'
    g.fillRect(0, 0, 512, 512)
    for (let x = 0; x < 512; x += 32)
      for (let y = 0; y < 512; y += 32) {
        g.fillStyle = 'hsl(' + (222 + rng() * 16) + ',52%,' + (18 + rng() * 9) + '%)'
        g.beginPath()
        g.roundRect(x + 0.4, y + 0.4, 31.2, 31.2, 3)
        g.fill()
        g.fillStyle = '#a9c2ed52'
        g.fillRect(x + 16, y, 1, 32)
      }
    g.fillStyle = '#b28857'
    for (let j = 0; j < 512; j += 128) g.fillRect(j, 0, 3, 512)
    for (let j = 0; j < 512; j += 256) g.fillRect(0, j, 512, 3)
  })
}

// Work in the ship frame (+Y towards the docking ring). Batch the static
// elements by finish so each insulation seam doesn't cost a draw call.
export function ship(paint: Paint) {
  const stripe = paint.primary
  const root = new T.Group()
  const batches = new Map<Finish, T.BufferGeometry[]>()
  const rng = random(72)
  const windows = new T.MeshPhongMaterial({
    color: 0x102946,
    specular: 0xc5e4ff,
    shininess: 17,
    emissive: 0x0e2039,
  })
  const foil = new T.MeshPhongMaterial({
    color: 0xd59025,
    specular: 0xffd26c,
    shininess: 30,
    flatShading: true,
  })
  const ceramic = new T.MeshPhongMaterial({ map: hull(paint), specular: 0x363e41, shininess: 32 })
  const cells = new T.MeshPhongMaterial({ map: solarCells(), specular: 0x4960a0, shininess: 18 })
  const interior = new T.MeshPhongMaterial({ color: 0x141824, side: T.BackSide })
  const lamp = new T.MeshBasicMaterial({ color: 0xbbf7ff })
  function part(
    shape: T.BufferGeometry,
    finish: Finish,
    x: number,
    y: number,
    z: number,
    angles: [number, number, number] = [0, 0, 0],
  ) {
    shape.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...angles, 'YXZ')))
    shape.translate(x, y, z)
    const batch = batches.get(finish) ?? []
    batch.push(shape.index ? shape.toNonIndexed() : shape)
    batches.set(finish, batch)
  }
  function drum(y: number, r: number, h: number, finish: Finish, top = r, x = 0, z = 0, segments = 48) {
    part(new T.CylinderGeometry(top, r, h, segments, 1, false, Math.PI), finish, x, y, z)
  }
  function rim(y: number, r: number, thickness: number, finish: Finish, x = 0, z = 0) {
    part(new T.TorusGeometry(r, thickness, 6, 40), finish, x, y, z, [Math.PI / 2, 0, 0])
  }
  function plate(a: number, y: number, r: number, w: number, h: number, d: number, finish: Finish, tilt = 0) {
    part(new T.BoxGeometry(w, h, d), finish, Math.sin(a) * r, y, Math.cos(a) * r, [tilt, a, 0])
  }
  function bar(a: number[], b: number[], r: number, finish: Finish) {
    const A = new T.Vector3(...a),
      B = new T.Vector3(...b)
    const shape = new T.CylinderGeometry(r, r, A.distanceTo(B), 6)
    shape.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize()),
    )
    part(shape, finish, ...A.lerp(B, 0.5).toArray())
  }
  // Heat shield, pressure hull, flight deck, forward probe.
  drum(3.75, 1.55, 4.3, ceramic)
  for (const y of [1.55, 5.87]) {
    drum(y, 1.58, 0.25, basalt)
    rim(y, 1.59, 0.045, silver)
    rim(y + 0.13, 1.58, 0.038, titanium)
  }
  drum(6.56, 1.545, 1.26, ivory, 1.07)
  drum(6.42, 1.47, 0.61, basalt, 1.24)
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12
    if (i % 3 !== 2) {
      plate(a, 6.42, 1.337, 0.55, 0.44, 0.06, windows, -0.355)
      plate(a, 6.56, 1.295, 0.49, 0.024, 0.058, silver, -0.355)
    }
    if (i % 3 !== 0) {
      plate(a, 5.55, 1.55, 0.145, 0.4, 0.065, titanium)
      plate(a, 2.6, 1.57, 0.33, 0.18, 0.095, basalt)
    }
    if (i % 3 === 2 && i !== 2 && i !== 8) {
      plate(a, 4.45, 1.56, 0.34, 2, 0.085, silver)
      plate(a, 4.1, 1.617, 0.25, 0.5, 0.05, stripe)
      plate(a, 5.21, 1.617, 0.25, 0.032, 0.05, basalt)
    }
  }
  drum(7.25, 1.07, 0.18, stripe, 1)
  drum(7.44, 0.99, 0.21, titanium, 0.78)
  drum(7.71, 0.72, 0.45, basalt)
  for (const y of [7.54, 7.81, 7.96]) rim(y, 0.72, 0.055, silver)
  drum(7.98, 0.61, 0.045, titanium)
  drum(8, 0.51, 0.04, basalt)
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6
    plate(a, 8, 0.675, 0.1, 0.25, 0.11, titanium)
    plate(a, 7.06, 1.155, 0.13, 0.07, 0.06, i % 2 ? basalt : lamp)
  }
  // Docking bay and paired, braced service structures.
  drum(0.67, 1.22, 1.6, basalt)
  drum(0.4, 1.44, 0.58, titanium)
  drum(0.44, 1.48, 0.41, stripe)
  drum(0.45, 1.5, 0.07, ivory)
  drum(-0.68, 1.56, 1.5, basalt)
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    plate(a, 1.05, 1.335, 0.22, 0.65, 0.2, i % 2 ? gold : silver)
    plate(a, -0.58, 1.56, 0.5, 1.21, 0.11, i % 3 ? ivory : titanium)
    plate(a, -0.46, 1.63, 0.33, 0.51, 0.05, basalt)
    for (let j = 0; j < 5; j++) plate(a, -0.64 + j * 0.085, 1.655, 0.33, 0.023, 0.035, titanium)
  }
  // Crumpled insulation around the propellant core.
  const blanket = new T.CylinderGeometry(1.39, 1.39, 3.45, 80, 25, true)
  const pos = blanket.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const k = 1 + rng() * 0.058
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k)
  }
  part(blanket, foil, 0, -3, 0)
  drum(-3, 1.395, 3.42, gold)
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8
    plate(a, -3, 1.5, 0.12, 3.6, 0.15, silver)
    if (i % 2) {
      const x = Math.sin(a) * 1.53,
        z = Math.cos(a) * 1.53
      drum(-3.12, 0.435, 2.76, ivory, 0.435, x, z, 20)
      for (const y of [-1.74, -4.5]) {
        part(new T.SphereGeometry(0.426, 16, 10), titanium, x, y, z)
        drum(y, 0.46, 0.19, stripe, 0.46, x, z, 20)
      }
      plate(a, -3.15, 1.965, 0.08, 2.54, 0.045, titanium)
    }
  }
  for (const y of [-1.33, -2, -3.87, -4.65]) rim(y, 1.51, 0.065, basalt)
  drum(-4.89, 1.92, 0.64, silver, 1.61)
  drum(-5.25, 1.92, 0.22, stripe)
  drum(-5.54, 1.82, 0.37, basalt)
  for (let i = 0; i < 20; i++) {
    const a = (i * tau) / 20
    plate(a, -5.48, 1.82, 0.24, 0.25, 0.08, titanium)
    plate(a, -5.36, 1.914, 0.12, 0.33, 0.04, ivory)
  }
  // Engine chambers and open bells with reinforcement hoops.
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.5) * tau) / 4,
      r = i === 4 ? 0 : 1.345
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r
    drum(-6.05, 0.4, 0.84, titanium, 0.575, x, z, 24)
    for (let j = 0; j < 4; j++) rim(-5.82 - j * 0.135, 0.51 - j * 0.027, 0.052, j % 2 ? basalt : gold, x, z)
    part(new T.CylinderGeometry(0.352, 0.865, 1.51, 32, 1, true), basalt, x, -7.19, z)
    part(new T.CylinderGeometry(0.323, 0.826, 1.51, 32, 1, true), interior, x, -7.19, z)
    for (const d of [0.2, 0.32, 0.69, 0.94, 1])
      rim(-6.43 - d * 1.51, 0.353 + d * 0.513, 0.032, d === 1 ? silver : titanium, x, z)
    drum(-6.51, 0.25, 0.08, 0x315e89, 0.25, x, z)
  }
  for (const side of [-1, 1]) {
    bar([1.54 * side, -0.44, 0], [6.35 * side, -0.44, 0], 0.09, silver)
    for (const dy of [-1, 1]) {
      bar([1.35 * side, -0.44 + dy * 0.68, 0], [2.46 * side, -0.44, 0], 0.066, titanium)
      for (let i = 0; i < 2; i++) {
        const x = (3.53 + i * 2.155) * side,
          y = -0.44 + dy * 1.32
        part(new T.BoxGeometry(2.117, 2.51, 0.07), cells, x, y, 0)
        for (const h of [-1.267, 1.267]) part(new T.BoxGeometry(2.16, 0.054, 0.08), gold, x, y + h, 0)
        for (const w of [-1.063, 1.063]) part(new T.BoxGeometry(0.044, 2.51, 0.09), silver, x + w, y, 0)
      }
    }
    for (const k of [2.02, 2.25, 4.62, 6.73])
      part(new T.BoxGeometry(0.165, 0.264, 0.25), k > 3 ? basalt : gold, k * side, -0.44, 0)
    // Forward antenna mast and redundant side-mounted RCS pods.
    bar([side * 1.35, 5.64, 0], [side * 1.97, 5.65, 0], 0.13, silver)
    bar([side * 1.92, 5.66, 0], [side * 1.92, 7.55, 0], 0.034, titanium)
    bar([side * 1.92, 6.87, 0], [side * 1.92, 7.12, 0], 0.05, stripe)
    part(new T.SphereGeometry(0.06, 8, 6), lamp, side * 1.92, 7.55, 0)
    for (const y of [1.53, -4.79]) {
      const x = side * (y > 0 ? 1.82 : 2.03)
      part(new T.BoxGeometry(0.67, 0.7, 0.84), ivory, x, y, 0)
      part(new T.BoxGeometry(0.69, 0.16, 0.86), stripe, x, y, 0)
      plate((side * Math.PI) / 2, y + 0.245, Math.abs(x) + 0.336, 0.15, 0.065, 0.035, lamp)
      for (const z of [-0.19, 0.19]) {
        part(new T.CylinderGeometry(0.166, 0.087, 0.27, 12), basalt, x + 0.44 * side, y, z, [
          0,
          0,
          (-side * Math.PI) / 2,
        ])
      }
    }
  }
  for (const [finish, shapes] of batches) {
    const material =
      finish instanceof T.Material
        ? finish
        : new T.MeshPhongMaterial({ color: finish, shininess: 23, specular: 0x3b3937 })
    const mesh = new T.Mesh(mergeGeometries(shapes), material)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
  }
  const beacon = texture(64, 64, (g) => {
    const falloff = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    falloff.addColorStop(0, '#fff')
    falloff.addColorStop(0.09, '#ff754a')
    falloff.addColorStop(0.31, '#ff562092')
    falloff.addColorStop(1, '#ff320000')
    g.fillStyle = falloff
    g.fillRect(0, 0, 64, 64)
  })
  const lights = new T.SpriteMaterial({ map: beacon, blending: T.AdditiveBlending, depthWrite: false })
  for (const side of [-1, 1]) {
    const light = new T.Sprite(lights)
    light.position.set(6.78 * side, -0.44, 0.15)
    light.scale.setScalar(0.89)
    root.add(light)
  }
  const jets: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = []
  const plume = texture(128, 128, (g) => {
    for (let x = 0; x < 128; x++) {
      const life = 1 - x / 128,
        w = 6 + x * 0.33
      const shade = g.createLinearGradient(0, 64 - w, 0, 64 + w)
      shade.addColorStop(0, 'transparent')
      shade.addColorStop(0.37, 'rgba(113,190,255,' + life ** 2 * 0.56 + ')')
      shade.addColorStop(0.5, 'rgba(228,250,255,' + life ** 3 + ')')
      shade.addColorStop(0.63, 'rgba(113,190,255,' + life ** 2 * 0.56 + ')')
      shade.addColorStop(1, 'transparent')
      g.fillStyle = shade
      g.fillRect(x, 0, 1, 128)
    }
  })
  for (const side of [-1, 1]) {
    const mat = new T.MeshBasicMaterial({
      map: plume,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    })
    for (const z of [-0.19, 0.19]) {
      const mesh = new T.Mesh(new T.PlaneGeometry(2, 1.4).translate(1, 0, 0), mat)
      mesh.position.set(side * (side > 0 ? 2.395 : 2.605), side > 0 ? 1.53 : -4.79, z)
      mesh.rotation.y = side > 0 ? 0 : Math.PI
      root.add(mesh)
      jets.push(mesh)
    }
  }
  function pulse(power: number, time: number) {
    lights.opacity = 0.14 + 0.86 * Math.pow(Math.max(0, Math.sin(time * 3)), 24)
    for (const jet of jets) {
      jet.visible = power > 0.01
      jet.scale.x = power
      jet.material.opacity = power
    }
  }
  return { root, pulse }
}

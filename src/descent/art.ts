import type { Paint } from '../render/palette.ts'
import type { Descent } from './flight.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '../render/worlds.ts'

const ivory = 0xe9e8da,
  black = 0x1c2634,
  alloy = 0x8290a1,
  gold = 0xe59738,
  mint = 0x7affd5
// Bake stationary details into a single lit hull and a single emissive trim.
function kit() {
  const batches: T.BufferGeometry[][] = [[], []]
  function part(
    shape: T.BufferGeometry,
    col: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    rotation: T.Quaternion | null,
    lit = false,
  ) {
    if (shape.index) shape = shape.toNonIndexed()
    if (rotation) shape.applyQuaternion(rotation)
    shape.translate(x, y, z)
    const color = new T.Color(col)
    const colors = new Float32Array(shape.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    shape.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    batches[Number(lit)].push(shape)
  }
  function drum(
    y: number,
    top: number,
    base: number,
    h: number,
    color: T.ColorRepresentation,
    x = 0,
    z = 0,
    n = 16,
    lit = false,
  ) {
    part(new T.CylinderGeometry(top, base, h, n), color, x, y, z, null, lit)
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: T.ColorRepresentation,
    lit = false,
    angle = 0,
  ) {
    part(
      new T.BoxGeometry(w, h, d),
      color,
      x,
      y,
      z,
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), angle),
      lit,
    )
  }
  function rod(a: T.Vector3Tuple, b: T.Vector3Tuple, r: number, col: number) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a))
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())
    part(
      new T.CylinderGeometry(r, r, v.length(), 6),
      col,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      q,
    )
  }
  function build() {
    const group = new T.Group()
    for (const [i, shapes] of batches.entries()) {
      if (!shapes.length) continue
      const Mat = i ? T.MeshBasicMaterial : T.MeshPhongMaterial
      const mesh = new T.Mesh(mergeGeometries(shapes), new Mat({ vertexColors: true }))
      mesh.castShadow = mesh.receiveShadow = !i
      group.add(mesh)
    }
    return group
  }
  return { drum, box, rod, build }
}
export function craft(paint: Paint) {
  const { drum, box, rod, build } = kit()
  drum(1.04, 0.46, 0.84, 1.14, black)
  drum(0.54, 0.83, 0.86, 0.12, alloy)
  drum(0.45, 0.68, 0.68, 0.07, 0x95eaff, 0, 0, 16, true)
  drum(1.7, 1.73, 1.49, 0.54, alloy, 0, 0, 8)
  drum(2.35, 1.78, 1.78, 0.85, gold, 0, 0, 8)
  drum(2.8, 1.86, 1.86, 0.22, black, 0, 0, 8)
  drum(3.25, 1.43, 1.76, 0.7, ivory, 0, 0, 12)
  drum(3.95, 1.15, 1.44, 0.82, 0x172c43, 0, 0, 12)
  drum(4.65, 0.66, 1.24, 0.68, ivory, 0, 0, 12)
  drum(5, 0.78, 0.78, 0.17, black)
  drum(5.16, 0.57, 0.65, 0.16, alloy)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      x = Math.sin(a),
      z = Math.cos(a)
    rod([1.43 * x, 3.45, 1.43 * z], [1.16 * x, 4.32, 1.16 * z], 0.055, ivory)
    box(1.72 * x, 2.28, 1.72 * z, 0.32, 0.7, 0.27, black, false, a)
    box(1.77 * x, 2.48, 1.77 * z, 0.18, 0.08, 0.22, i % 3 ? ivory : mint, true, a)
  }
  for (const dx of [-1, 1]) {
    box(dx * 1.9, 3.04, 0, 0.62, 1.2, 1, ivory)
    box(dx * 1.91, 3.24, 0, 0.64, 0.23, 1.02, paint.primary)
    drum(2.32, 0.26, 0.43, 0.38, black, dx * 1.91)
    rod([dx * 1.91, 3.5, 0], [dx * 1.91, 4.96, 0], 0.04, alloy)
    box(dx * 1.91, 4.96, 0, 0.14, 0.14, 0.14, 0xff8344, true)
    for (const dz of [-1, 1]) {
      const foot: T.Vector3Tuple = [dx * 2.54, 0.17, dz * 2.02]
      rod([dx * 1.34, 2.64, dz], foot, 0.113, ivory)
      rod([dx * 0.37, 1.65, dz * 1.1], foot, 0.079, alloy)
      rod([dx * 1.17, 1.9, dz * 0.34], foot, 0.071, black)
      drum(0.1, 0.24, 0.48, 0.2, gold, foot[0], foot[2], 8)
    }
  }
  for (let i = 0; i < 5; i++) box(0, 1.62 + 0.23 * i, 1.84, 0.69, 0.065, 0.12, ivory)
  for (const dx of [-1, 1]) rod([dx * 0.35, 1.4, 1.84], [dx * 0.35, 3, 1.84], 0.055, black)
  return build()
}

export function outpost(paint: Paint, f: Descent) {
  const { drum, box, rod, build } = kit()
  const r = f.radius + 3
  drum(-0.43, r + 0.55, r + 1, 0.73, black, 0, 0, 32)
  drum(-0.065, r + 0.24, r + 0.24, 0.12, 0x425566, 0, 0, 32)
  drum(0.015, r - 0.3, r - 0.3, 0.04, mint, 0, 0, 32, true)
  drum(0.04, r - 0.55, r - 0.55, 0.04, 0x526474, 0, 0, 32)
  drum(0.07, 2.8, 2.8, 0.02, ivory, 0, 0, 32)
  drum(0.09, 2.5, 2.5, 0.02, black, 0, 0, 32)
  for (let i = 0; i < 40; i++) {
    const a = (i * Math.PI) / 20
    box(
      r * Math.sin(a),
      0.03,
      r * Math.cos(a),
      i % 5 ? 0.52 : 1,
      0.12,
      0.32,
      i % 5 ? paint.primary : mint,
      i % 5 === 0,
      a,
    )
  }
  for (const side of [-1, 1]) {
    box(side, 0.12, 0, 0.48, 0.02, 3, ivory)
    for (const dz of [-1, 1]) {
      const x = side * r,
        z = dz * 3
      drum(0.77, 0.13, 0.26, 1.54, black, x, z)
      drum(1.87, 0.155, 0.155, 0.68, mint, x, z, 8, true)
    }
  }
  box(0, 0.12, 0, 1.68, 0.02, 0.44, ivory)
  const rng = random(43)
  for (const side of [-1, 1]) {
    const x = side * 18,
      z = -20
    rod([x, -3, z], [x, 12, z], 0.17, alloy)
    for (const dz of [-1, 1]) rod([x + side, -3, z + 2 * dz], [x, 9, z], 0.11, black)
    box(x, 12, z, 1.2, 0.4, 0.8, 0xff7640, true)
    for (let i = 0; i < 5; i++) {
      const px = x + side * (i * 6),
        pz = z - rng() * 11 - 5
      box(px, -0.72, pz, 5.86, 6, 5.25, i % 2 ? alloy : ivory)
      box(px, 0.52, pz + 2.68, 5.45, 0.11, 0.18, alloy)
      box(px, 1.55, pz + 2.68, 5.4, 1, 0.2, black)
      for (let k = -2; k < 3; k++)
        box(px + k, 1.6, pz + 2.81, 0.79, 0.38, 0.1, i % 2 ? 0xffb950 : 0xc8e8ff, true)
      drum(2.73, 1.36, 1.72, 0.86, alloy, px, pz)
      box(px, 3.3, pz, 1.65, 0.28, 1.78, black)
    }
    for (let i = 0; i < 9; i++) box(side * (12 + i * 3), -0.15, 1, 0.5, 1.2, 0.25, 0xffb34f, true)
  }
  const root = build()
  root.userData.padRadius = r
  return root
}

const palettes = [
  [0x9aa3b6, 0x40506a, 0x152039, 0xffd9aa, 0x72c4ff],
  [0xc87a54, 0x65342b, 0x381827, 0xffc784, 0xff9149],
  [0xcaeeff, 0x628aac, 0x122541, 0xeaffff, 0x62ffec],
]
export function surface(level: number) {
  const rng = random(65 + level)
  const [rock, shadow, fog, sun, water] = palettes[level]
  const hills = Array.from({ length: 54 }, () => [rng() * 6.28, rng() * 490 + 95, 18 + rng() * 91])
  const wave = (x: number, z: number) =>
    Math.sin(x + Math.sin(z * 0.7)) * Math.cos(z * 0.91 + Math.sin(x * 0.6))
  const geo = new T.PlaneGeometry(1, 1, 232, 164)
  const p = geo.attributes.position
  const color = new Float32Array(3 * p.count)
  for (let i = 0; i < p.count; i++) {
    const a = 2 * Math.PI * p.getX(i)
    const u = p.getY(i) + 0.5
    const r = u * (98 + 940 * u * u * u)
    const x = r * Math.cos(a),
      z = r * Math.sin(a)
    const outer = T.MathUtils.smoothstep(r, 35, 170)
    let y = 0
    if (r > 40)
      for (const [a, d, h] of hills) {
        y = Math.max(y, h - 0.51 * Math.hypot(x - d * Math.cos(a), z - d * Math.sin(a)))
      }
    const n =
      wave(x / 72, z / 68) +
      0.53 * wave(x / 32, z / 28) +
      0.24 * wave(x / 14, z / 13) +
      0.11 * wave(x / 7, z / 6)
    const fine = wave(x * 0.47, z * 0.41) + 0.52 * wave(x * 2.3, z * 2.1) + 0.44 * rng()
    const shoulder = T.MathUtils.smoothstep(Math.abs(z), 5, 32) * T.MathUtils.smoothstep(r, 14, 35)
    const slope = 0.45 + 0.45 * T.MathUtils.smoothstep(Math.abs(x), 30, 140)
    p.setXYZ(i, x, -0.65 + shoulder * (n * 1.6 + fine * 0.35 + outer * slope * (y + 21 * n + 8)), z)
    new T.Color(rock).lerp(new T.Color(shadow), 0.31 + 0.17 * fine + 0.13 * n).toArray(color, i * 3)
  }
  geo.setAttribute('color', new T.BufferAttribute(color, 3))
  geo.computeVertexNormals()
  const ground = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true }))
  ground.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 soil;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsoil=position.xz;')
    shader.fragmentShader =
      `varying vec2 soil;
      float grit(vec2 v){
        vec3 q=fract(vec3(v.xyx)*.1031);
        q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
      }
      float regolith(vec2 v){
        vec2 p=floor(v),s=fract(v);s=s*s*(3.-2.*s);
        return mix(mix(grit(p),grit(p+vec2(1,0)),s.x),mix(grit(p+vec2(0,1)),grit(p+1.),s.x),s.y);
      }\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float gritLayer=regolith(soil*.26)+.6*regolith(soil*1.24)+.4*regolith(soil*4.5);
      float grain=grit(floor(soil*32.));
      diffuseColor.rgb*=.55+.4*gritLayer+.1*grain;`,
      )
  }
  ground.receiveShadow = true
  const boulder = new T.IcosahedronGeometry(1, 0)
  const rocks = new T.InstancedMesh(boulder, new T.MeshLambertMaterial({ color: rock }), 620)
  const b = new T.Object3D()
  for (let i = 0; i < rocks.count; i++) {
    const r = 12 + rng() * 82,
      a = rng() * 6.28,
      s = 0.15 + Math.pow(rng(), 6) * 1.6
    b.position.set(Math.sin(a) * r, -0.64, Math.cos(a) * r)
    b.rotation.set(rng() * 5, rng() * 5, rng() * 5)
    b.scale.set(s, s * 0.6, s * 0.94)
    b.updateMatrix()
    rocks.setMatrixAt(i, b.matrix)
  }
  rocks.castShadow = true
  rocks.receiveShadow = true
  ground.add(rocks)
  return { ground, fog, sun, water }
}

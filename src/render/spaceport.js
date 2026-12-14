import { sign } from './sign.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from './worlds.js'
import { tau } from '../flight/sim.js'

// Batch each static structure, including the painted markings and railings.
// The pad origin is the deck centre, with the access road pointing south.
export function spaceport() {
  const site = new T.Group(),
    rng = random(722)
  const steel = 0x424f65,
    navy = 0x17253c,
    silver = 0x9daaba,
    rust = 0xb74524,
    gold = 0xffab34,
    white = 0xe7e7de
  const pieces = []
  function add(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
    const rgb = new T.Color(color),
      colors = new Float32Array(3 * g.attributes.position.count)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces.push(g)
  }
  const box = (color, x, y, z, w, h, d, rx, ry, rz) =>
    add(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz)
  const drum = (color, x, y, z, r, h, segments = 24) =>
    add(new T.CylinderGeometry(r, r, h, segments), color, x, y, z)
  function batch(lit = false) {
    const mesh = new T.Mesh(
      mergeGeometries(pieces),
      lit
        ? new T.MeshBasicMaterial({ vertexColors: true })
        : new T.MeshLambertMaterial({ vertexColors: true }),
    )
    site.add(mesh)
    for (const g of pieces) g.dispose()
    pieces.length = 0
    return mesh
  }
  // Elevated reinforced deck with expansion joints and a service trench.
  box(navy, 0, -2, 0, 21.8, 3.9, 15.6)
  box(steel, 0, -0.38, 0, 22.4, 0.66, 16)
  for (let i = -5; i <= 5; i++)
    for (let j = -4; j < 4; j++)
      box([0x6f7a89, 0x677384, 0x717b88][Math.floor(rng() * 3)], 2 * i, -0.063, 2 * j + 1, 1.98, 0.08, 1.98)
  for (const sign of [-1, 1]) {
    box(white, 0, 0.02, sign * 6.4, 21, 0.025, 0.08)
    box(gold, 0, 0.02, sign * 6.64, 21, 0.025, 0.06)
    for (let i = -10; i <= 10; i++) {
      box(silver, i, -0.34, sign * 8.02, 0.09, 0.56, 0.08)
      box(i % 2 ? gold : navy, i, 0.025, sign * 7.85, 0.92, 0.03, 0.24, 0, 0.16)
      if (Math.abs(i) > 4) box(gold, i, 0.26, sign * 7.55, 0.04, 0.52, 0.04)
      if (i % 2 === 0) box(steel, i, -2, sign * 7.8, 0.27, 3.8, 0.34)
    }
    for (const x of [-7.7, 7.7]) for (const y of [0.28, 0.54]) box(gold, x, y, sign * 7.55, 5.6, 0.036, 0.036)
    for (let i = -7; i <= 7; i++) box(gold, sign * 10.76, 0.28, i, 0.04, 0.56, 0.04)
    for (const y of [0.27, 0.55]) box(gold, sign * 10.76, y, 0, 0.035, 0.04, 14.2)
  }
  for (let i = 0; i < 4; i++) {
    add(new T.RingGeometry(4.94, 5.03, 48, 1, (i * tau) / 4 + 0.06, 1.45), white, 0, 0.032, 0, -Math.PI / 2)
  }
  // Access ramp, hardstand and approach road.
  drum(steel, 0, -4.4, 0, 26, 1, 80)
  drum(0x535f70, 0, -3.9, 0, 23, 0.12, 80)
  box(steel, 0, -2, 14, 6, 0.38, 12.8, 0.302)
  for (const sign of [-1, 1]) box(gold, sign * 2.92, -1.78, 14, 0.14, 0.15, 12.8, 0.302)
  box(steel, 0, -4.1, 47, 6, 0.6, 54)
  for (let i = 0; i < 17; i++) box(white, 0, -3.775, 22 + 3 * i, 0.13, 0.035, 1.7)
  for (let i = 0; i < 64; i++) {
    const a = (i * tau) / 64
    box(i % 4 ? white : gold, Math.sin(a) * 21, -3.81, Math.cos(a) * 21, 0.24, 0.04, 1, 0, a)
  }
  batch()
  // Red and graphite service gantry, independently hidden when it would
  // pass directly between the vehicle and the orbit camera.
  const x = -8.2,
    z = -3.1
  box(navy, x, 8, z, 1.34, 16, 1.54)
  for (let i = 0; i < 6; i++)
    box(i % 2 ? steel : 0x2f3948, x - 0.58 + i * 0.23, 8, z + 0.793, 0.096, 16, 0.05)
  for (let i = 0; i < 8; i++) {
    box(steel, x + 0.36, 2 * i + 1, z + 0.85, 0.35, 0.56, 0.1)
    box(0xffb443, x + 0.36, 2 * i + 1.13, z + 0.91, 0.21, 0.083, 0.02)
  }
  for (const dx of [-1, 1])
    for (const dz of [-1, 1]) {
      box(rust, x + dx, 8, z + dz, 0.19, 16.2, 0.19)
      box(silver, x + dx * 0.8, 8, z + dz * 0.83, 0.08, 16, 0.08)
    }
  for (let i = 0; i < 8; i++) {
    box(steel, x, i * 2 + 0.12, z, 2.52, 0.23, 2.5)
    for (const side of [-1, 1]) {
      box(rust, x, i * 2 + 1, z + side * 1.04, 2.79, 0.15, 0.12, 0, 0, (i % 2 ? -1 : 1) * 0.785)
      box(rust, x + side * 1.04, i * 2 + 1, z, 0.12, 0.15, 2.79, (i % 2 ? -1 : 1) * 0.785)
      box(gold, x, 2 * i + 0.48, z + side * 1.2, 2.48, 0.039, 0.035)
    }
    if (i % 2) {
      box(steel, x + 2.42, 2 * i + 0.12, z, 4.95, 0.36, 0.87)
      box(navy, x + 2.4, 2 * i - 0.13, z, 4.9, 0.09, 0.69)
      for (let j = 0; j < 11; j++) box(gold, x + j * 0.48, 2 * i + 0.51, z + 0.4, 0.03, 0.44, 0.03)
      box(gold, x + 2.4, 2 * i + 0.73, z + 0.4, 4.9, 0.04, 0.04)
      box(white, x + 1.7, 2 * i + 0.67, z, 1.22, 0.83, 1.12)
      box(navy, x + 1.7, 2 * i + 0.8, z + 0.575, 0.99, 0.3, 0.035)
    }
  }
  for (let i = 0; i < 4; i++) drum(i % 2 ? silver : steel, x - 1.27, 7.3, z - 0.6 + 0.4 * i, 0.12, 14.6, 8)
  box(steel, x, 16, z, 2.6, 0.34, 2.6)
  box(silver, x, 16.61, z, 1.5, 1, 1.6)
  box(navy, x, 16.7, z + 0.82, 1.37, 0.37, 0.05)
  drum(white, x, 18, z, 0.05, 3)
  drum(0xff2811, x, 19.53, z, 0.12, 0.2)
  const tower = batch()
  const badge = sign(6)
  badge.rotation.set(0, -Math.PI / 2, Math.PI / 2)
  badge.position.set(x - 1.43, 10, z)
  tower.add(badge)
  // Outlying propellant farm and vehicle hangars.
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const tx = side * (24 + j * 5),
        tz = -17 + 3 * j
      drum(steel, tx, -4, tz, 2.5, 1.9)
      drum(white, tx, -1.25, tz, 2, 4.5)
      drum(rust, tx, 0.68, tz, 2.04, 0.34)
      add(new T.SphereGeometry(1.98, 18, 10).scale(1, 0.42, 1), silver, tx, 1, tz)
      box(steel, tx, -1, tz + 2, 0.23, 5.2, 0.16)
    }
    for (let j = 0; j < 3; j++) {
      const hx = side * (23 + j * 7)
      box(silver, hx, -2.85, 17, 6, 4, 11)
      box(navy, hx, -2.7, 11.48, 4.9, 3, 0.06)
      box(white, hx, -0.8, 17, 6.24, 0.27, 11.3)
      box(rust, hx, -1.22, 17, 6.08, 0.29, 11.06)
    }
    for (const tz of [-9, 9]) {
      const tx = side * 15
      drum(steel, tx, -0.1, tz, 0.11, 8, 10)
      box(navy, tx, 4, tz, 1.9, 0.89, 0.23)
      for (let i = -2; i <= 2; i++)
        box(0xffedb2, tx + i * 0.36, 4, tz - Math.sign(tz) * 0.12, 0.22, 0.56, 0.1)
    }
  }
  batch()
  // Coastal spit with a broken edge and windbreaks.
  drum(0xb89d79, 0, -6.4, 0, 64, 2.4, 64)
  drum(0x43795c, 0, -5.35, 0, 61, 1.24, 64)
  for (let i = 0; i < 570; i++) {
    const a = tau * rng(),
      r = 32 + rng() * 31
    if (r * Math.abs(Math.sin(a)) < 4) continue
    const size = 0.55 + rng() * 2.4
    const shape = new T.SphereGeometry(size, 6, 4).scale(1, 0.44 + rng() * 0.45, 1)
    add(shape, [0x244e4b, 0x275f51, 0x588954, 0x719e5d][i % 4], Math.sin(a) * r, -4.93, Math.cos(a) * r)
  }
  const island = batch()
  for (let i = -10; i <= 10; i += 2)
    for (const sign of [-1, 1]) box(0xffc451, i, -0.31, 8.08 * sign, 0.33, 0.079, 0.06)
  batch(true)
  return { site, tower, island }
}

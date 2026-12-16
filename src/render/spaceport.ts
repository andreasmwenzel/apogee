import { sign } from './sign.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { apronRadius, gantry, hangar, tanks } from '../world/spaceport.ts'
import { tau } from '../flight/sim.ts'

// Batch each static structure, including the painted markings and railings.
// The pad origin is the deck centre, with the service road running west.
export function spaceport() {
  const site = new T.Group()
  const steel = 0x424f65,
    navy = 0x17253c,
    silver = 0x9daaba,
    rust = 0xe65a24,
    gold = 0xffab34,
    white = 0xe7e7de
  const pieces: T.BufferGeometry[] = []
  function add(
    g: T.BufferGeometry,
    color: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
    const rgb = new T.Color(color),
      colors = new Float32Array(3 * g.attributes.position.count)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces.push(g)
  }
  const box = (
    color: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx?: number,
    ry?: number,
    rz?: number,
  ) => add(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz)
  const drum = (
    color: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    segments = 24,
  ) => add(new T.CylinderGeometry(r, r, h, segments), color, x, y, z)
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
  // A low, walkable apron. Leave sightlines across the valley open at eye height.
  const ring = (
    color: T.ColorRepresentation,
    inner: number,
    outer: number,
    y: number,
    start = 0,
    span = tau,
  ) => add(new T.RingGeometry(inner, outer, 96, 1, start, span), color, 0, y, 0, -Math.PI / 2)
  drum(0x878e97, 0, -0.24, 0, apronRadius, 0.48, 96)
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    ring(i % 2 ? 0x9ca4ab : 0x949da7, 5.5, 10.9, 0.006, a + 0.002, tau / 16 - 0.004)
    ring(white, 9.94, 10.05, 0.018, a + 0.04, tau / 16 - 0.04)
  }
  drum(steel, 0, 0.025, 0, 5.5, 0.05, 96)
  ring(navy, 1.45, 4.25, 0.06)
  ring(gold, 4.7, 4.84, 0.06)
  ring(white, 5.23, 5.3, 0.06)
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48
    box(
      i % 6 ? silver : white,
      4.48 * Math.sin(a),
      0.066,
      4.48 * Math.cos(a),
      i % 6 ? 0.045 : 0.16,
      0.012,
      i % 6 ? 0.19 : 0.37,
      0,
      a,
    )
    box(steel, 2.84 * Math.sin(a), 0.07, 2.84 * Math.cos(a), 0.124, 0.02, 2.64, 0, a)
  }
  for (const side of [-1, 1]) {
    box(white, 7.65, 0.025, side * 1.2, 4.2, 0.02, 0.1)
    box(steel, -15, -0.14, side * 2.6, 10, 0.31, 0.25)
    box(gold, -15, 0.023, side * 2.33, 10, 0.016, 0.08)
    for (let i = 0; i < 3; i++)
      box(white, 7.2 + i * 0.8, 0.026, side * 0.36, 0.11, 0.02, 0.92, 0, -side * 0.62)
  }
  box(0x626e7e, -24.5, -0.18, 0, 30, 0.34, 5)
  for (let i = 0; i < 10; i++) box(white, -11.5 - i * 2.8, 0.011, 0, 1.4, 0.021, 0.1)
  batch()
  // Open truss with two service landings, set behind the vehicle.
  const { x, z } = gantry
  for (const side of [-1, 1]) {
    for (const dz of [-1, 1]) box(white, x + side, 7, z + dz, 0.17, 14, 0.17)
    box(steel, x + side * 0.54, 7, z - 0.72, 0.17, 14, 0.19)
    for (let i = 0; i < 7; i++) {
      const angle = ((i % 2 ? -1 : 1) * Math.PI) / 4
      box(i > 4 ? rust : silver, x, 2 * i + 1, z + side, 2.73, 0.13, 0.14, 0, 0, angle)
      box(i > 4 ? rust : silver, x + side, 2 * i + 1, z, 0.14, 0.13, 2.73, angle)
    }
  }
  for (let i = 0; i <= 7; i++) box(i > 4 ? rust : steel, x, 2 * i, z, 2.28, 0.18, 2.28)
  for (const y of [6, 12]) {
    box(navy, x + 1.65, y, z, 6, 0.28, 2.55)
    box(silver, x + 3.8, y - 0.36, z, 1.5, 0.45, 1.5)
    for (const dz of [-1, 1]) {
      for (let i = 0; i <= 6; i++) box(gold, x - 1.3 + i * 0.98, y + 0.46, z + dz * 1.23, 0.043, 0.7, 0.043)
      box(gold, x + 1.65, y + 0.82, z + dz * 1.23, 6, 0.046, 0.046)
    }
  }
  box(white, x, 13.22, z, 2.11, 1.46, 2.13)
  box(navy, x, 13.4, z + 1.08, 1.96, 0.49, 0.06)
  drum(silver, x, 15, z, 0.045, 2)
  const tower = batch()
  const badge = sign(5)
  badge.rotation.z = Math.PI / 2
  badge.position.set(x, 8.96, z + 1.21)
  tower.add(badge)
  // Keep the service yard together on the west side, clear of the survey paths.
  box(0x68727c, -30, -0.22, 0, 21, 0.4, 30)
  for (const { x, z } of tanks) {
    drum(steel, x, 0.23, z, 2.23, 0.58)
    drum(white, x, 2.55, z, 2, 4.2)
    drum(rust, x, 4.15, z, 2.02, 0.37)
    add(new T.SphereGeometry(1.99, 20, 10).scale(1, 0.41, 1), silver, x, 4.62, z)
    box(steel, x, 2.4, z + 2, 0.23, 4.8, 0.15)
  }
  const { x: hx, z: hz } = hangar
  box(silver, hx, 2.75, hz, 14, 5.7, 10)
  box(white, hx, 5.68, hz, 14.4, 0.2, 10.4)
  box(rust, hx, 5.15, hz, 14.08, 0.34, 10.08)
  for (const side of [-1, 1]) {
    box(navy, hx + side * 7.03, 2.19, hz, 0.1, 4.48, 8)
    for (let i = 0; i < 6; i++) box(steel, hx + side * 7.1, 0.4 + i * 0.72, hz, 0.08, 0.65, 7.6)
  }
  const yard = batch()
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * tau) / 12
    box(0xffce84, 10.43 * Math.sin(a), 0.036, 10.43 * Math.cos(a), 0.52, 0.055, 0.13, 0, a)
  }
  batch(true)
  // The crew lift runs from the command module to a recess in the apron.
  box(steel, 0, -0.115, 0, 1.42, 0.22, 1.28)
  box(gold, 0, -0.06, 0.65, 1.44, 0.11, 0.06)
  for (const side of [-1, 1]) {
    box(gold, side * 0.65, 0.41, -0.55, 0.05, 0.82, 0.05)
    box(steel, side * 0.65, 0.41, 0.55, 0.05, 0.82, 0.05)
    box(gold, side * 0.65, 0.82, 0, 0.05, 0.05, 1.16)
  }
  const lift = batch()
  box(steel, 0.5, -0.09, 0, 1, 0.16, 1)
  box(gold, 0.5, 0.3, -0.47, 1, 0.04, 0.04)
  const bridge = batch()
  drum(steel, 0, 0.5, 0, 0.25, 1)
  const piston = batch()
  lift.visible = piston.visible = bridge.visible = false
  return { site, tower, yard, lift, piston, bridge }
}

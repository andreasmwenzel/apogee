import * as T from 'three'
import { metal, type Paint } from '../../src/render/palette.ts'
import { setVertexColor } from '../../src/render/resources.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Meridian 01. The origin is at deck height, with the service platforms facing +X.
export function meridianTower(paint: Paint) {
  const dark = 0x253342,
    steel = metal.structuralSteel,
    edge = 0x77838b,
    white = 0xd5d7d1
  const bits: T.BufferGeometry[] = []
  function piece(
    geo: T.BufferGeometry,
    col: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    angle = 0,
  ) {
    geo.rotateZ(angle).translate(x, y, z)
    setVertexColor(geo, col)
    bits.push(geo)
  }
  function box(
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    piece(new T.BoxGeometry(w, h, d), c, x, y, z, angle)
  }
  function strut(
    c: T.ColorRepresentation,
    x: number,
    y: number,
    u: number,
    v: number,
    z: number,
    w: number,
    d: number,
  ) {
    box(c, (x + u) / 2, (y + v) / 2, z, Math.hypot(u - x, v - y), w, d, Math.atan2(v - y, u - x))
  }
  box(dark, 0, 0.23, 0, 2.77, 0.46, 2.1)
  box(edge, 0, 0.54, 0, 2.64, 0.16, 1.99)
  // Enclosed lift on the outboard edge. A single painted number reads from the pad camera.
  box(steel, -0.81, 7.68, 0, 1, 14.68, 1.66)
  for (const side of [-1, 1]) {
    const z = side * 0.84
    box(white, -0.83, 7.7, z, 0.86, 14.46, 0.06)
    box(paint.primary, -0.83, 11.72, z * 1.045, 0.87, 1.68, 0.05)
    box(paint.primary, -0.83, 10.67, z * 1.045, 0.87, 0.15, 0.05)
    box(dark, -0.83, 2.5, z * 1.045, 0.87, 3.82, 0.05)
    for (const x of [-1.32, -0.315, 1.18]) box(steel, x, 7.71, z, 0.145, 14.6, 0.15)
    for (let j = 0; j < 6; j++) {
      const y = 0.54 + 2.42 * j
      const a = j % 2 ? 1.18 : -0.31,
        b = j % 2 ? -0.31 : 1.18
      strut(steel, a, y, b, y + 2.42, z, 0.145, 0.13)
      box(steel, 0.45, y, z, 1.6, 0.155, 0.16)
    }
    for (const y of [4.86, 7.7, 10.53, 14.2]) box(edge, -0.83, y, z * 1.043, 0.83, 0.045, 0.02)
    // Painted 01 on both faces, built into the same batch.
    for (const x of [-1.069, -0.814])
      box(white, side * (x + 0.83) - 0.83, 11.65, side * 0.914, 0.074, 0.523, 0.018)
    for (const y of [11.35, 11.95]) box(white, -0.83 - side * 0.111, y, side * 0.914, 0.326, 0.077, 0.018)
    box(white, -0.83 + side * 0.245, 11.65, side * 0.914, 0.085, 0.67, 0.018)
    strut(white, -0.83 + side * 0.14, 11.83, -0.83 + side * 0.24, 11.95, side * 0.914, 0.075, 0.018)
  }
  for (let j = 1; j < 6; j++) box(steel, 1.18, 0.54 + 2.42 * j, 0, 0.16, 0.155, 1.79)
  // Two fixed access decks, stowed clear of the vehicle.
  for (const [y, end] of [
    [5.38, 3.15],
    [12.64, 3.95],
  ]) {
    box(dark, (end - 1.43) / 2, y, 0, end + 1.43, 0.28, 2.02)
    box(edge, (end - 1.43) / 2, y + 0.146, 0, end + 1.43, 0.055, 2.045)
    for (const side of [-1, 1]) {
      strut(steel, 1.14, y - 1.29, end - 0.36, y - 0.08, side * 0.69, 0.175, 0.14)
      box(paint.dark, (end - 1.39) / 2, y + 0.64, side * 0.96, end + 1.39, 0.057, 0.05)
      for (let j = 0; j <= 5; j++)
        box(paint.dark, -1.37 + ((end + 1.33) * j) / 5, y + 0.39, side * 0.96, 0.047, 0.5, 0.045)
    }
    box(paint.dark, end - 0.04, y + 0.64, 0, 0.05, 0.057, 1.96)
    box(paint.primary, end - 0.24, y - 0.005, 0, 0.49, 0.26, 2.04)
  }
  box(dark, -0.05, 15.09, 0, 2.96, 0.26, 2.1)
  box(paint.primary, -0.05, 15.27, 0, 2.98, 0.12, 2.12)
  box(white, -0.32, 15.71, 0, 1.93, 0.77, 1.58)
  box(dark, -0.32, 16.15, 0, 2.12, 0.16, 1.72)
  for (const side of [-1, 1]) box(dark, -0.13, 15.79, side * 0.795, 1.34, 0.29, 0.025)
  box(steel, -0.9, 16.38, 0, 0.32, 0.35, 0.32)
  piece(new T.CylinderGeometry(0.036, 0.059, 1.81, 8), edge, -0.9, 17.36, 0)
  piece(new T.CylinderGeometry(0.085, 0.085, 0.18, 8), 0xed4029, -0.9, 18.33, 0)
  const geometry = mergeGeometries(bits)
  for (const part of bits) part.dispose()
  if (!geometry) throw new Error('Incompatible Meridian tower geometry')
  const tower = new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true }))
  tower.name = 'Meridian 01'
  tower.castShadow = tower.receiveShadow = true
  tower.position.set(-8.2, 0, -4.18)
  tower.rotation.y = -0.58
  return tower
}

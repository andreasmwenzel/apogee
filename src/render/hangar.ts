import { required } from '../required.ts'
import { sign } from './sign.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Open the camera-facing walls of the integration bay. Each wall shares
// the same two geometry batches, including its gantries and safety lights.
export function hangar() {
  const root = new T.Group(),
    wall = new T.Group()
  const pieces: T.BufferGeometry[][] = [[], []]
  function box(
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    lit = false,
  ) {
    const g = new T.BoxGeometry(w, h, d).rotateZ(roll).translate(x, y, z)
    const colors = new Float32Array(g.attributes.position.count * 3),
      color = new T.Color(c)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces[+lit].push(g)
  }
  const beam = 0x22313e,
    steel = 0x415367,
    gold = 0xbb6921,
    shadow = 0x121f2c
  box(shadow, 0, 15, -27, 55, 35, 1)
  for (let x = -26; x < 27; x += 2) {
    box(x % 4 ? 0x2b3b4a : 0x304252, x, 14, -26.4, 1.97, 32, 0.12)
    for (let j = -3; j <= 3; j++) box(beam, x + 0.26 * j, 14, -26.3, 0.026, 32, 0.08)
  }
  for (let y = 0; y <= 30; y += 5) {
    box(beam, 0, y, -26, 54, 0.3, 0.4)
    for (let x = -24; x <= 24; x += 8) {
      box(steel, x, y + 2.5, -25.9, 0.18, 5.5, 0.25)
      box(beam, x + 4, y + 2.5, -25.6, 0.15, 9.28, 0.3, (y % 2 ? 1 : -1) * 1.02)
    }
  }
  for (let x = -20; x <= 20; x += 10) {
    box(shadow, x, 14, -25.1, 1.1, 32, 0.7)
    box(steel, x - 0.47, 14, -24.6, 0.15, 32, 0.52)
    box(steel, x + 0.47, 14, -24.6, 0.15, 32, 0.52)
    for (let y = 1; y < 30; y += 1.6)
      box(beam, x, y, -24.9, 0.11, 1.87, 0.16, (y % 3.2 > 1.6 ? 1 : -1) * 0.52)
    for (let y = 3; y < 28; y += 7) {
      box(beam, x, y, -24.6, 0.68, 3.3, 0.37)
      box(0xaff6ff, x, y, -24.35, 0.17, 2.9, 0.06, 0, true)
    }
  }
  for (const y of [5.8, 16.5, 26.2]) {
    box(shadow, 0, y, -23.3, 49, 0.53, 5)
    box(steel, 0, y - 0.29, -20.8, 49, 0.22, 0.31)
    for (let x = -24; x <= 24; x += 1.5) box(gold, x, y + 0.65, -20.8, 0.046, 1, 0.06)
    for (let k = 0; k < 2; k++) box(gold, 0, y + 0.7 + k * 0.45, -20.81, 49, 0.054, 0.08)
    for (let x = -20; x <= 20; x += 5) {
      box(0xabcdea, x, y - 0.47, -21.25, 2.3, 0.083, 0.21, 0, true)
      box(0xff8943, x, y + 0.23, -20.68, 0.15, 0.11, 0.06, 0, true)
    }
  }
  for (const x of [-14, 14]) {
    box(beam, x, 2, -25, 6, 6, 0.8)
    box(0x0c1520, x, 1.8, -24.5, 5.4, 5.2, 0.35)
    box(0x91c0dc, x, 4.8, -24.3, 4, 0.13, 0.1, 0, true)
  }
  for (const [i, list] of pieces.entries()) {
    const mesh = new T.Mesh(
      mergeGeometries(list),
      i ? new T.MeshBasicMaterial({ vertexColors: true }) : new T.MeshLambertMaterial({ vertexColors: true }),
    )
    wall.add(mesh)
    for (const g of list) g.dispose()
  }
  const badge = sign(7.5)
  badge.position.set(-14.8, 12, -24)
  wall.add(badge)
  const walls: T.Group[] = []
  for (let i = 0; i < 4; i++) {
    const w = wall.clone()
    w.rotation.y = (i * Math.PI) / 2
    root.add(w)
    walls.push(w)
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const g = required(canvas.getContext('2d'))
  g.fillStyle = '#253346'
  g.fillRect(0, 0, 1024, 1024)
  g.translate(512, 512)
  for (let j = -512; j <= 512; j += 32) {
    g.fillStyle = '#1a2737'
    g.fillRect(j, -512, 1, 1024)
    g.fillRect(-512, j, 1024, 1)
  }
  for (const r of [102, 119, 230, 235]) {
    g.strokeStyle = r === 119 ? '#f6ab46' : '#798c99'
    g.setLineDash(r === 119 ? [6, 5] : [])
    g.lineWidth = r === 119 ? 6 : 1
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.stroke()
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const floor = new T.Mesh(new T.PlaneGeometry(54, 54), new T.MeshBasicMaterial({ map: tex }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.73
  root.add(floor)
  return {
    root,
    update(camera: T.PerspectiveCamera) {
      for (const w of walls) {
        const normal = new T.Vector3(0, 0, -1).applyQuaternion(w.quaternion)
        w.visible = camera.position.dot(normal) < 18
      }
    },
  }
}

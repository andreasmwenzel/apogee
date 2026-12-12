import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { parts, paints } from './parts.js'
export { paints } from './parts.js'
const black = '#172238',
  steel = '#576780',
  white = '#f3f4ef',
  grey = '#bac4d1',
  silver = '#8694a7'
const tau = Math.PI * 2

function decal(paint, booster) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const g = canvas.getContext('2d')
  g.fillStyle = white
  g.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 16; i++) {
    g.fillStyle = '#8190a044'
    g.fillRect(i * 64, 0, 1.6, 1024)
    for (let j of [11, 1012, 364, 370, 750]) {
      g.fillStyle = '#71849a72'
      g.fillRect(0, j, 1024, 1.5)
      g.fillStyle = steel
      g.fillRect(i * 64 + 5, j + 5, 2, 2)
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = i * 128 + 5
    g.fillStyle = '#718199'
    g.fillRect(x, 798, 15, 5)
    g.fillStyle = paint
    g.fillRect(x, 809, 14, 6)
    for (let j = 0; j < 6; j++) {
      g.fillStyle = grey
      g.fillRect(x, 819 + j * 4, 18, 2)
    }
  }
  for (let x of [0, 512, 1024]) {
    g.save()
    g.translate(x, 0)
    if (booster) {
      g.fillStyle = black
      g.fillRect(-14, 0, 28, 140)
      g.fillStyle = paint
      g.fillRect(-14, 148, 28, 14)
      g.fillStyle = steel
      g.fillRect(-12, 726, 24, 70)
    } else {
      g.fillStyle = white
      g.fillRect(-50, 38, 100, 650)
      g.fillStyle = paint
      g.beginPath()
      g.arc(0, 133, 54, 0, tau)
      g.fill()
      g.fillStyle = white
      g.beginPath()
      g.moveTo(16, 89)
      g.lineTo(28, 170)
      g.lineTo(0, 142)
      g.lineTo(-40, 158)
      g.fill()
      g.fillStyle = black
      g.font = 'bold 75px sans-serif'
      g.textAlign = 'center'
      for (let i = 0; i < 6; i++) g.fillText('APOGEE'[i], 0, 291 + i * 76)
      g.fillRect(-32, 770, 64, 5)
    }
    g.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
export function rocket(config, count) {
  const paint = paints[config.paint],
    body = new T.Group()
  const enginePart = parts.engine[config.engine],
    booster = parts.boost[config.boost],
    pod = parts.pod[config.pod],
    upper = parts.upper[config.upper]
  const nozzles = [],
    anchors = {}
  let slot = 'engine'
  const materials = new Map()
  function part(geometry, color, x, y, z = 0) {
    if (!materials.has(color))
      materials.set(
        color,
        new T.MeshPhongMaterial({
          color: color.isTexture ? 0xffffff : color,
          map: color.isTexture ? color : null,
          shininess: color === black ? 44 : 18,
          specular: color === black ? 0x394559 : 0x232323,
        }),
      )
    const obj = new T.Mesh(geometry, materials.get(color))
    obj.position.set(x, y, z)
    obj.userData.slot = slot
    body.add(obj)
    return obj
  }
  function tube(x, y, r, h, color, top = r) {
    return part(new T.CylinderGeometry(top, r, h, 80), color, x, y + h / 2)
  }
  function box(x, y, z, w, h, d, col) {
    return part(new T.BoxGeometry(w, h, d), col, x, y, z)
  }
  function strip(x, y, r, h, color, n = 48) {
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n
      box(x + Math.sin(a) * r, y + h / 2, Math.cos(a) * r, 0.026, h, 0.026, color).rotation.y = a
    }
  }
  function engine(x, y, r) {
    tube(x, y, r, 0.87 * r, black, 0.49 * r)
    for (let i = 0; i < 6; i++)
      tube(x, y + i * 0.116 * r, r * (1.03 - i * 0.065), 0.035 * r, i === 0 ? grey : steel)
    tube(x, y + 0.76 * r, 0.59 * r, 0.2 * r, silver)
    tube(x, y + 0.96 * r, 0.71 * r, 0.19 * r, black)
  }
  function fin(x, y, r, dir) {
    const previous = slot
    slot = 'fins'
    const size = parts.fins[config.fins].width
    const shape = new T.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(size, -0.2)
    shape.lineTo(size, 0.56)
    shape.lineTo(0, parts.fins[config.fins].height)
    shape.closePath()
    const geo = new T.ExtrudeGeometry(shape, {
      depth: 0.095,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 1,
    })
    const f = part(geo, paint, x + dir * (r - 0.06), y, -0.05)
    f.scale.x = dir
    box(x + dir * (r + size - 0.06), y + 0.2, 0, 0.055, 0.78, 0.15, black)
    slot = previous
  }
  let y = 0
  const height = parts.tank[config.tank].length
  if (count > 1) {
    const { r, bells } = enginePart
    for (let i = 0; i < bells; i++) {
      const angle = (tau * i) / bells,
        x = bells === 1 ? 0 : Math.sin(angle) * 0.65,
        z = bells === 1 ? 0 : Math.cos(angle) * 0.65
      const first = body.children.length
      engine(x, 0, r)
      for (const m of body.children.slice(first)) m.position.z = z
      nozzles.push([x, 0, z, r])
    }
    anchors.engine = [0, 0.55, 0]
    slot = 'tank'
    anchors.tank = [0, height * 0.5 + 2.43, 0]
    anchors.boost = [1.78, 2 + height * 0.44, 0]
    anchors.fins = [count === 3 ? 2.7 : 1.38, 2.1, 0]
    tube(0, r, 0.78, 1.23 - r, steel, 1.03)
    tube(0, 1.18, 1.052, 0.35, black)
    tube(0, 1.52, 1.06, 0.15, paint)
    tube(0, 1.66, 1.04, 0.77, black)
    strip(0, 1.66, 1.043, 0.77, steel, 60)
    tube(0, 2.43, 1.04, height, decal(paint, false))
    slot = 'utility'
    for (const [i, mount] of config.mounts.entries()) {
      const { shape } = parts.utility[mount.index],
        base = body.children.length
      box(0, 0, 0.04, 0.48, 0.58, 0.12, black)
      box(0, 0, 0.15, 0.4, 0.5, 0.13, grey)
      if (shape === 'solar' || shape === 'grid') {
        box(0, 0, 0.63, 0.12, 0.14, 1, steel)
        box(0, 0, 1.94, 1.4, 0.08, 2.38, shape === 'solar' ? '#244699' : silver)
        for (let k = 0; k < 8; k++) box(0, 0, 0.8 + k * 0.32, 1.42, 0.106, 0.02, grey)
        box(0, 0, 1.94, 0.03, 0.1, 2.38, white)
      } else if (shape === 'dish') {
        part(new T.CylinderGeometry(0.52, 0.1, 0.34, 32), white, 0, 0, 0.37).rotation.x = Math.PI / 2
        box(0, 0, 0.68, 0.055, 0.055, 0.46, black)
        part(new T.SphereGeometry(0.1), paint, 0, 0, 0.9)
      } else if (shape === 'lamp' || shape === 'lens') {
        part(new T.CylinderGeometry(0.21, 0.195, 0.25, 20), black, 0, 0, 0.33).rotation.x = Math.PI / 2
        part(new T.SphereGeometry(0.16), shape === 'lamp' ? paint : '#2094db', 0, 0, 0.43)
      } else if (shape === 'rod') {
        box(0, 0.57, 0.3, 0.046, 1.62, 0.046, silver)
        part(new T.SphereGeometry(0.09), paint, 0, 1.38, 0.3)
      } else {
        box(0, 0, 0.29, 0.59, shape === 'bay' ? 0.91 : 0.56, 0.42, shape === 'bay' ? '#cb8c30' : grey)
        for (const k of [-1, 1]) box(0, k * 0.17, 0.51, 0.59, 0.05, 0.055, black)
      }
      for (const mesh of body.children.slice(base)) {
        mesh.position.z += 1.04
        mesh.position.y += 2.43 + height * mount.at
        mesh.position.applyAxisAngle(new T.Vector3(0, 1, 0), mount.angle)
        mesh.rotateOnWorldAxis(new T.Vector3(0, 1, 0), mount.angle)
        mesh.userData.mount = i
      }
    }
    slot = 'tank'
    y = height + 2.43
    for (let i of [-1, 1]) {
      box(0.92 * i, 2.38 + height / 2, 0.49, 0.085, height, 0.094, grey)
      if (count === 2 && config.fins) fin(0, 1.42, 1.04, i)
    }
    tube(0, y, 1.055, 0.14, grey)
    tube(0, y + 0.14, 1.04, 0.56, paint)
    tube(0, y + 0.7, 1.054, 0.11, white)
    tube(0, y + 0.81, 1.052, 0.79, black)
    strip(0, y + 0.86, 1.055, 0.63, steel, 36)
    tube(0, y + 1.58, 1.065, 0.1, silver)
    y += 1.68
  } else if (count > 0) {
    slot = 'upper'
    engine(0, 0, 0.73)
    nozzles.push([0, 0, 0, 0.73])
    y = 0.81
  }
  if (count > 0) {
    slot = 'upper'
    anchors.upper = [0, y + 1.2, 0]
    tube(0, y, 1.057, 0.18, black)
    tube(0, y + 0.18, 1.046, upper.length, white)
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12
      if (i % 2 === 0)
        part(new T.CylinderGeometry(1.05, 1.05, 0.64, 10, 1, true, a - 0.26, 0.52), black, 0, y + 0.53)
      box(
        Math.sin(a) * 1.05,
        y + upper.length * 0.86,
        Math.cos(a) * 1.05,
        0.13,
        0.1,
        0.024,
        steel,
      ).rotation.y = a
    }
    tube(0, y + upper.length * 0.7, 1.05, 0.025, silver)
    tube(0, y + upper.length + 0.18, 1.066, 0.09, silver)
    y += upper.length + 0.27
  } else {
    y = 0.2
    tube(0, 0, 1.12, 0.2, black, 1.06)
  }
  slot = 'pod'
  anchors.pod = [0, y + 1.36, 0]
  if ([1, 3, 6].includes(config.pod)) {
    tube(0, y, 1.05, 1.45 * pod.length, white)
    tube(0, y + pod.length, 1.06, 0.32, paint)
    part(new T.SphereGeometry(1.05, 48, 32, 0, tau, 0, Math.PI / 2), white, 0, y + 1.45)
    y += 1.45 * pod.length + 1.05
  } else {
    const h = pod.length
    tube(0, y, 1.06, 0.28, black)
    tube(0, y + 0.28, 1.04, 1.13 * h, white, 0.89)
    tube(0, y + 0.28 + 1.13 * h, 0.89, 0.54 * h, black, 0.75)
    for (let i = -1; i <= 1; i++) {
      const a = i * 0.58
      part(
        new T.CylinderGeometry(0.785, 0.88, 0.36 * h, 14, 1, true, a - 0.21, 0.42),
        i === 1 ? '#7197b8' : '#294568',
        0,
        y + 0.28 + 1.4 * h,
      )
    }
    y += 0.28 + 1.67 * h
    tube(0, y, 0.757, 0.87, white, 0.43)
    tube(0, y + 0.87, 0.43, 0.24, paint, 0.3)
    tube(0, y + 1.11, 0.31, 0.17, black, 0.25)
    tube(0, y + 1.28, 0.25, 0.44, white, 0.04)
    y += 1.72
  }
  if (count === 3) {
    slot = 'boost'
    const r = booster.r,
      bh = height + booster.offset
    const skin = decal(paint, true)
    for (const dir of [-1, 1]) {
      const x = (1.12 + r) * dir
      nozzles.push([x, 0.12, 0, r * 0.8])
      engine(x, 0.12, r * 0.8)
      tube(x, 0.59, r * 0.71, 0.35, steel, r)
      tube(x, 0.93, r, 0.69, black)
      strip(x, 0.99, r, 0.51, steel, 30)
      tube(x, 1.62, r, bh, skin)
      tube(x, 1.73, r + 0.01, 0.35, paint)
      tube(x, 2.17, r + 0.012, 0.1, black)
      tube(x, bh + 0.82, r + 0.014, 0.16, silver)
      tube(x, bh + 1.56, r + 0.02, 0.19, black)
      tube(x, bh + 1.75, r, 0.76, white, r * 0.82)
      tube(x, bh + 2.51, r * 0.82, 1.11, paint, 0.045)
      for (const z of [2.8, bh + 0.6]) box(dir * 1.08, z, 0, 0.35, 0.24, 0.55, steel)
      if (config.fins) fin(x, 1.02, r, dir)
    }
  }
  // Combine fixed geometry while retaining the raycast slot and separation side.
  const batches = new Map()
  for (const piece of body.children) {
    const slot = piece.userData.slot
    if (slot === 'utility' || slot === 'fins' || !piece.geometry.index) continue
    piece.userData.side = slot === 'boost' ? Math.sign(piece.position.x) : 0
    const k = [slot, piece.userData.side, piece.material.id].join(':')
    if (!batches.has(k)) batches.set(k, [])
    batches.get(k).push(piece)
  }
  for (const batch of batches.values()) {
    if (batch.length < 2) continue
    const geometry = mergeGeometries(
      batch.map((piece) => {
        piece.updateMatrix()
        return piece.geometry.applyMatrix4(piece.matrix)
      }),
    )
    const grouped = new T.Mesh(geometry, batch[0].material)
    grouped.userData = batch[0].userData
    for (const piece of batch) {
      piece.removeFromParent()
      piece.geometry.dispose()
    }
    body.add(grouped)
  }
  const flames = []
  for (const [x, y, z, r] of nozzles) {
    const plume = new T.Group()
    for (const [width, length, color, opacity] of [
      [1.14, 6.8, 0xff7836, 0.36],
      [0.93, 5.25, 0xffc764, 0.76],
      [0.72, 3.5, 0xfffce3, 1],
    ]) {
      const bell = new T.Mesh(
        new T.ConeGeometry(width * r, length * r, 24),
        new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      )
      bell.rotation.z = Math.PI
      bell.position.y = -length * r * 0.5
      plume.add(bell)
    }
    plume.position.set(x, y, z)
    plume.visible = false
    body.add(plume)
    flames.push(plume)
  }
  body.position.y = -y / 2
  const root = new T.Group()
  root.add(body)
  return { root, body, height: y, anchors, flames, tankHeight: height }
}

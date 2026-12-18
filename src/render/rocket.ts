import { bells as bellStyles, tanks, type TankModel, type EngineModel } from './families.ts'
import { vehicleModels, metal, panel, safety } from './palette.ts'
import { component } from './components.ts'
import { required } from '../required.ts'
import { canopyColor } from './canopies.ts'
import { pipePaths } from './pipe-path.ts'
import { geometry, partOf, radial, mountId, mountFrame, radialBody } from '../vehicle/assembly.ts'
import * as T from 'three'
import { bellGeometry, linerMaterial, thrusterGeometry, bellCenters } from './engine.ts'
import { exhaust } from './exhaust.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { parts, type Design, type Part, type Surface, type Slot } from '../vehicle/parts.ts'

export type ModelDesign = Partial<Design> & { paint: number; sideOnly?: boolean }
type Row = ReturnType<typeof geometry>['rows'][number]
type Finish = T.ColorRepresentation | T.Material | T.Texture
type Jet = {
  jet: T.Mesh<T.ConeGeometry, T.MeshBasicMaterial>
  origin: T.Vector3
  axis: number
  offset: number
  direction: T.Vector3
  id: string
}
const black = panel.graphite,
  steel = metal.steel,
  white = panel.ivory,
  grey = '#bac4d1',
  silver = metal.silver,
  glass = '#23496a',
  alloy = '#bbc0c2'
const tau = Math.PI * 2

function decal(paint: string, booster: boolean, length = 0) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const g = required(canvas.getContext('2d'))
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
  // Recessed inspection covers and service markings share the existing skin.
  for (const x of [174, 338, 686, 850]) {
    g.lineWidth = 3
    g.strokeStyle = '#747c84'
    g.fillStyle = '#dce0e1'
    g.beginPath()
    g.roundRect(x - 24, 620, 48, 93, 8)
    g.fill()
    g.stroke()
    g.fillStyle = steel
    for (const dx of [-17, 14]) for (const y of [629, 703]) g.fillRect(x + dx, y, 3, 3)
    g.fillRect(x - 10, 645, 20, 4)
    g.fillStyle = paint
    g.fillRect(x - 10, 651, 20, 6)
    g.fillStyle = '#435262'
    g.fillRect(x - 8, 677, 16, 4)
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
      // Map the round insignia at a constant physical size on every tank.
      const compact = length < 4.4
      const aspect = (tau * 1.04) / length
      g.translate(0, compact ? 425 : 166)
      g.scale(1, aspect)
      g.translate(0, -133)
      g.fillStyle = white
      g.fillRect(-55, 68, 110, compact ? 132 : 627)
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
      if (!compact) {
        g.fillStyle = black
        g.font = 'bold 75px sans-serif'
        g.textAlign = 'center'
        for (let i = 0; i < 6; i++) g.fillText('APOGEE'[i], 0, 274 + i * 72)
      }
    }
    g.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

interface PieceData {
  slot: Slot
  node?: number
  rank?: number
  sideIndex?: number
  branchEngine?: boolean
  engineJoint?: T.Vector3
  side?: number
  onRadial?: boolean
  mount?: number
}

export class RocketPiece extends T.Mesh<T.BufferGeometry, T.Material> {
  override userData: PieceData

  constructor(geometry: T.BufferGeometry, material: T.Material, data: PieceData) {
    super(geometry, material)
    this.userData = data
  }
}

export function rocket(config: ModelDesign, count = Infinity, preview?: { host: number; branch: number }) {
  const models = vehicleModels(config),
    paint = models.paint.primary,
    body = new T.Group()
  // Empty slots reserve the attachment location only. No hardware is fitted.
  const layout = geometry(config, count)
  let meta: Omit<PieceData, 'slot'> = {}
  const up = new T.Vector3(0, 1, 0)
  const nozzles: { position: T.Vector3; radius: number; radial: boolean }[] = [],
    jets: Jet[] = []
  const tankSkins = new Map<string, T.Texture>()
  let boosterSkin: T.Texture | undefined
  let slot: Slot = 'engine'
  const materials = new Map<Finish, T.MeshPhongMaterial>()
  function part(geometry: T.BufferGeometry, color: Finish, x: number, y: number, z = 0) {
    if (!(color instanceof T.Material) && !materials.has(color))
      materials.set(
        color,
        new T.MeshPhongMaterial({
          color: color instanceof T.Texture ? 0xffffff : color,
          map: color instanceof T.Texture ? color : null,
          shininess: color === glass ? 85 : color === black ? 44 : 22,
          specular:
            color === glass ? 0xbdd9ff : color === alloy ? 0x686461 : color === black ? 0x394559 : 0x232323,
        }),
      )
    const obj = new RocketPiece(
      geometry,
      color instanceof T.Material ? color : required(materials.get(color)),
      { ...meta, slot },
    )
    obj.position.set(x, y, z)
    body.add(obj)
    return obj
  }
  function tube(x: number, y: number, r: number, h: number, color: Finish, top = r) {
    return part(new T.CylinderGeometry(top, r, h, 80), color, x, y + h / 2)
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, col: Finish) {
    return part(new T.BoxGeometry(w, h, d), col, x, y, z)
  }
  function strip(x: number, y: number, r: number, h: number, color: Finish, n = 48) {
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n
      box(x + Math.sin(a) * r, y + h / 2, Math.cos(a) * r, 0.026, h, 0.026, color).rotation.y = a
    }
  }
  const liners = new Map<boolean, ReturnType<typeof linerMaterial>>()
  const jacket = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x646b74, shininess: 32 })
  function engine(
    x: number,
    y: number,
    z: number,
    r: number,
    height: number,
    model: EngineModel,
    radial = false,
  ) {
    const { liner, shell } = bellGeometry(r, height, model)
    if (!liners.has(radial)) liners.set(radial, linerMaterial())
    part(liner, required(liners.get(radial)), x, y, z)
    part(shell, jacket, x, y, z)
    // Feed pipes and angled braces connect the neck to the engine plate.
    const { feeds } = bellStyles[model]
    for (let i = 0; i < feeds; i++) {
      const a = (i * tau) / feeds
      const pipe = i % 2 === 0
      const span = pipe ? 0.18 : 0.35
      const rise = (pipe ? 0.27 : 0.17) * height
      const mid = (pipe ? 0.39 : 0.44) + span / 2
      const radius = r * (pipe ? 0.042 : 0.034)
      const link = part(
        new T.CylinderGeometry(radius, radius, Math.hypot(span * r, rise), 8),
        pipe ? '#c57c4b' : grey,
        x + Math.sin(a) * r * mid,
        y + height - rise / 2,
        z + Math.cos(a) * r * mid,
      )
      link.rotation.set(Math.atan2(span * r, rise), a, 0, 'YXZ')
    }
  }
  function enginePlate(x: number, y: number, r: number) {
    // Recessed graphite backplate with a stepped clamp ring and fasteners.
    for (const [radius, thickness, offset, color] of [
      [0.91, 0.055, 0.018, steel],
      [0.87, 0.04, 0.042, '#273344'],
      [0.73, 0.028, 0.055, black],
    ] as const) {
      tube(x, y - offset * r, radius * r, thickness * r, color)
    }
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) * tau) / 16
      const bolt = part(
        new T.CylinderGeometry(0.028 * r, 0.028 * r, 0.031 * r, 6),
        silver,
        x + Math.sin(a) * r * 0.804,
        y - 0.049 * r,
        Math.cos(a) * r * 0.804,
      )
      bolt.rotation.y = a
    }
  }
  function engineCluster(
    x: number,
    y: number,
    r: number,
    bells: number,
    height: number,
    model: EngineModel,
    angle?: number,
    scale = 1,
  ) {
    const radial = angle != null
    for (const offset of bellCenters(bells, scale)) {
      const position = new T.Vector3(x + offset.x, y, offset.z)
      engine(position.x, y, position.z, r * scale, height, model, radial)
      // Radial parts are rotated as a group below. Match each individual jet.
      if (radial) position.applyAxisAngle(up, angle - Math.PI / 2)
      nozzles.push({ position, radius: r * scale, radial })
    }
  }
  function profile(y: number, color: Finish, points: number[][], x = 0) {
    part(
      new T.LatheGeometry(
        points.map(([r, h]) => new T.Vector2(r, h)),
        64,
      ),
      color,
      x,
      y,
    )
  }
  function fin(x: number, y: number, r: number, dir: number, fins: Part<'fins'>) {
    const previous = slot
    slot = 'fins'
    const size = fins.width
    const shape = new T.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(size, -0.2)
    shape.lineTo(size, 0.56)
    shape.lineTo(0, fins.height)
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
  let argent: ReturnType<typeof component> | undefined
  function equipment(mount: Surface & { id: string }, frame: ReturnType<typeof mountFrame>) {
    const { x, y, z, radius: r } = frame
    slot = 'utility'
    const device = parts.utility[mount.index],
      { shape } = device,
      base = body.children.length
    if (shape !== 'rcs') {
      box(0, 0, 0.04, 0.48, 0.58, 0.12, black)
      box(0, 0, 0.15, 0.4, 0.5, 0.13, grey)
    }
    if (shape === 'rcs') {
      const scale = device.id === 'utility-puff-rcs' ? 1.36 : 1.68
      argent ??= models.create(component, 'Argent')
      for (const { geometry, material } of argent) part(geometry, material, 0, 0).scale.setScalar(scale)
      // The flight mixer also commands an outward exhaust along the pad normal.
      const front = part(thrusterGeometry(), jacket, 0, 0, 0.23 * scale)
      front.rotation.x = Math.PI / 2
      front.scale.setScalar(0.65 * scale)
      for (let axis = 0; axis < 3; axis++) {
        const jet = new T.Mesh(
          new T.ConeGeometry(0.12, 1.25, 10),
          new T.MeshBasicMaterial({
            color: 0xa2edff,
            transparent: true,
            opacity: 0.68,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
        )
        jet.visible = false
        const depth = (axis === 2 ? 0.23 + 0.18 * 0.65 : 0.118) * scale
        const origin = new T.Vector3(
          x + (r + depth) * Math.sin(mount.angle),
          y - layout.height / 2,
          z + (r + depth) * Math.cos(mount.angle),
        )
        const direction = new T.Vector3().setComponent(axis, 1).applyAxisAngle(up, mount.angle)
        jets.push({ jet, origin, axis, direction, id: mount.id, offset: axis === 2 ? 0 : 0.23 * scale })
      }
    } else if (shape === 'wheel') {
      const radius = device.radius
      // Enclosed flywheel cartridge with a raised hub and copper rim.
      const disc = (r: number, z: number, depth: number, color: Finish) => {
        part(new T.CylinderGeometry(r, r, depth, 32), color, 0, 0, z).rotation.x = Math.PI / 2
      }
      disc(radius, 0.3, 0.21, steel)
      disc(radius * 0.93, 0.414, 0.035, metal.copper)
      disc(radius * 0.74, 0.43, 0.045, black)
      disc(radius * 0.33, 0.46, 0.04, silver)
      for (let i = 0; i < 6; i++) {
        const a = (tau * i) / 6
        box(
          Math.sin(a) * radius * 0.52,
          Math.cos(a) * radius * 0.52,
          0.462,
          0.03,
          radius * 0.38,
          0.025,
          grey,
        ).rotation.z = -a
      }
    } else if (shape === 'solar' || shape === 'grid') {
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
      mesh.position.z += r
      mesh.position.y += y
      mesh.position.applyAxisAngle(new T.Vector3(0, 1, 0), mount.angle)
      mesh.rotateOnWorldAxis(new T.Vector3(0, 1, 0), mount.angle)
      mesh.position.x += x
      mesh.position.z += z
      mesh.userData.mount = meta.sideIndex
    }
  }
  function sidePart(row: Row, m: Surface, frame: ReturnType<typeof mountFrame>) {
    const { angle, y } = frame
    const start = body.children.length
    const a = partOf(m)
    if (a.slot === 'utility' || !('length' in row.p)) return
    slot = m.slot
    if (a.slot === 'fins') {
      fin(0, y - 0.94, frame.radius, 1, a)
    } else if (a.slot !== 'separator') {
      const { radius: r, distance: x, bottom: base, length: bh } = radialBody(row.p.length, row.base, m)
      const motor =
        a.slot === 'tank'
          ? m.engine == null
            ? undefined
            : parts.engine[m.engine]
          : { r: r * 0.8, bells: 1, model: 'sustainer' as const }
      if (motor) {
        meta.branchEngine = m.slot === 'tank'
        if (meta.branchEngine)
          meta.engineJoint = new T.Vector3(x, base + 0.69, 0).applyAxisAngle(up, angle - Math.PI / 2)
        engineCluster(x, base, motor.r, motor.bells, 0.67, motor.model, angle, meta.branchEngine ? 0.78 : 1)
        meta.branchEngine = false
        delete meta.engineJoint
      }
      enginePlate(x, base + 0.69, r * 0.73)
      tube(x, base + 0.69, r * 0.73, 0.31, steel, r)
      tube(x, base + 0.96, r * 1.02, 0.05, alloy)
      tube(x, base + 1, r, 0.56, black)
      strip(x, base + 1, r, 0.5, steel, 20)
      if (a.slot === 'tank') tankShell(a.model, x, base + 1.56, r, bh)
      else {
        tube(x, base + 1.56, r, bh, (boosterSkin ??= decal(paint, true)))
        tube(x, base + 1.69, r + 0.01, 0.22, paint)
      }
      tube(x, base + bh + 1.56, r, 0.2, black)
      tube(x, base + bh + 1.76, r, 0.38, white, r * 0.96)
      tube(x, base + bh + 2.14, r * 0.96, 0.22, white, r * 0.86)
      profile(
        base + bh + 2.36,
        paint,
        [
          [r * 0.86, 0],
          [r * 0.72, 0.23],
          [r * 0.51, 0.51],
          [r * 0.23, 0.8],
          [0.047, 0.9],
          [0, 0.9],
        ],
        x,
      )
      for (const h of [1.96, bh + 1.2]) box(1.09, base + h, 0, 0.38, 0.24, 0.52, steel)
    }
    if (a.slot === 'separator' || (m.separator != null && m.separator >= 0)) {
      box(1.1, y, 0, 0.4, 1.1, 0.58, black)
      for (const d of [-1, 0, 1]) box(1.1, y + d * 0.32, 0, 0.42, 0.16, 0.6, safety.stripe)
    }
    for (const mesh of body.children.slice(start)) {
      mesh.position.applyAxisAngle(up, angle - Math.PI / 2)
      mesh.rotateOnWorldAxis(up, angle - Math.PI / 2)
      mesh.position.x += frame.x
      mesh.position.z += frame.z
    }
  }
  function tankShell(model: TankModel, x: number, y: number, r: number, h: number) {
    const style = tanks[model]
    if (model === 'classic' || model === 'banded') {
      const key = model + ':' + h
      if (!tankSkins.has(key)) tankSkins.set(key, decal(paint, false, h))
      tube(x, y, r, h, required(tankSkins.get(key)))
    } else if (model === 'insulated') {
      tube(x, y, r, h, style.shell)
      for (let i = 1; i < Math.ceil(h / 0.85); i++)
        tube(x, y + (h * i) / Math.ceil(h / 0.85), r + 0.004, 0.019, '#8c482e')
      for (const t of [0, 0.94]) strip(x, y + h * t, r, h * 0.06, white, 36)
    } else {
      const n = style.ribs
      const face = r * Math.cos(Math.PI / n)
      tube(x, y, face - 0.02, h, black)
      const panelled = model === 'panelled'
      const span = r * Math.sin(Math.PI / n)
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n
        const panel = (z: number, length: number, depth: number, width: number, color: string) => {
          box(x + Math.sin(a) * depth, y + z, Math.cos(a) * depth, width, length, 0.055, color).rotation.y = a
        }
        panel(h / 2, h - 0.115, face - 0.0275, span * 1.9, panelled ? white : style.shell)
        if (panelled) {
          for (let j = 0; j < 4; j++) panel(0.22 + j * 0.063, 0.027, face, span * 1.23, steel)
          panel(h * 0.79, 0.29, face, span * 0.51, i % 3 === 0 ? paint : silver)
        } else panel(h / 2, h - 0.15, face, 0.052, steel)
      }
    }
    for (const t of style.hoops) {
      const thick = model === 'insulated' ? 0.14 : 0.084
      tube(
        x,
        y + h * t - thick / 2,
        r + 0.028,
        thick,
        model === 'banded' ? black : model === 'insulated' ? white : steel,
      )
      if (model === 'banded' || model === 'panelled') tube(x, y + h * t - 0.017, r + 0.035, 0.034, paint)
    }
  }

  function mountedParts(row: Row) {
    const { n, base } = row
    if (n.slot !== 'tank') return
    for (const [sideIndex, m] of n.sides.entries()) {
      if (m.slot === 'chute') continue
      if (preview && sideIndex !== preview.branch && !(m.onRadial && radial(n.sides[preview.branch])))
        continue
      const side = radial(m) || m.onRadial
      if (side && count < layout.sideRank) continue
      for (let k = 0; k < m.copies; k++) {
        const frame = mountFrame(n, base, m, k)
        meta = {
          node: row.i,
          sideIndex,
          rank: side ? layout.sideRank : row.rank,
          onRadial: m.onRadial,
          side: radial(m) ? frame.angle : frame.axis,
        }
        if (m.slot === 'utility')
          equipment({ ...m, angle: frame.angle, id: m.ids?.[k] ?? mountId(row.i, sideIndex, k) }, frame)
        else sidePart(row, m, frame)
      }
    }
  }
  if (count === 0) tube(0, 0, 1.12, 0.2, black, 1.06)
  for (const row of layout.rows) {
    const { n, p, base } = row
    if (preview && preview.host !== row.i) continue
    if (preview && p.slot !== 'pod') {
      mountedParts(row)
      continue
    }
    slot = n.slot
    let y = base
    meta = { node: row.i, rank: row.rank }

    const above = !preview ? layout.rows[row.i - 1]?.n : undefined
    if (above?.separator === 0) {
      // Pick the joint on its upper host, but release it with the lower stage.
      for (const { geometry, material } of models.create(component, 'Summit')) {
        const clamp = part(geometry, material, 0, row.top - 0.28)
        clamp.userData.slot = 'separator'
        clamp.userData.node = row.i - 1
        clamp.scale.set(1.12 / 1.625, 0.32 / 0.384, 1.12 / 1.625)
      }
    } else if (above?.separator != null && above.separator >= 0) {
      const y = row.top - 0.28
      tube(0, y, 1.1, 0.32, black)
      tube(0, y + 0.08, 1.115, 0.16, above.separator === 2 ? '#73e3c8' : safety.stripe)
      strip(0, y + 0.04, 1.12, 0.24, steel, 16)
    }
    if (p.slot === 'engine' && row !== layout.rows.at(-1)) {
      tube(0, y, 1.045, 1.2, black)
      strip(0, y + 0.15, 1.05, 0.87, steel, 48)
      tube(0, y + 0.76, 1.073, 0.145, bellStyles[p.model].jacket)
      tube(0, y + 0.06, 1.06, 0.1, paint)
    } else if (p.slot === 'engine') {
      const height = p.bells > 1 ? 0.8 : 0.68 + p.r * 0.4
      engineCluster(0, y, p.r, p.bells, height, p.model)
      enginePlate(0, y + height + 0.045, 1)
      tube(0, y + height + 0.045, 0.97, 1.155 - height, steel, 1.03)
      tube(0, y + 1.115, 1.036, 0.052, alloy)
      tube(0, y + 1.167, 1.04, 0.033, black)
    } else if (p.slot === 'tank') {
      if (!config.sideOnly) {
        tube(0, y, 1.052, 0.32, black)
        tube(0, y + 0.32, 1.06, 0.15, paint)
        tube(0, y + 0.47, 1.04, 0.76, black)
        strip(0, y + 0.47, 1.043, 0.75, steel, 60)
        tankShell(p.model, 0, y + 1.23, 1.04, p.length)
        for (const dir of [-1, 1]) {
          const start = y + 1.23
          const conduit = part(
            new T.CylinderGeometry(0.042, 0.042, p.length - 0.18, 10),
            alloy,
            0.91 * dir,
            start + p.length / 2,
            0.56,
          )
          for (let i = 0; i < 4; i++) {
            const h = start + 0.11 + (i * (p.length - 0.22)) / 3
            box(
              conduit.position.x,
              h,
              0.56,
              0.125,
              i === 0 || i === 3 ? 0.21 : 0.055,
              0.14,
              i === 0 || i === 3 ? steel : grey,
            ).rotation.y = dir * 1.02
          }
        }
        y += 1.23 + p.length
        tube(0, y, 1.055, 0.11, grey)
        tube(0, y + 0.11, 1.04, 0.22, paint)
        tube(0, y + 0.33, 1.05, 0.2, black)
        tube(0, y + 0.53, 1.06, 0.09, silver)
      }
    } else {
      for (const [j, m] of n.sides.entries()) {
        if (m.slot !== 'chute' || (preview && j !== preview.branch)) continue
        meta.sideIndex = j
        slot = 'chute'
        if (parts.chute[m.index].radial && !config.sideOnly) {
          for (let k = 0; k < m.copies; k++) {
            const a = Math.PI / 2 + (k * tau) / m.copies
            const x = Math.sin(a) * 1.08,
              z = Math.cos(a) * 1.08
            box(x, y + 0.95, z, 0.56, 0.91, 0.42, steel).rotation.y = a
            box(x, y + 1, z, 0.51, 0.65, 0.47, canopyColor(m.index, paint)).rotation.y = a
            box(x, y + 1, z, 0.14, 0.67, 0.49, white).rotation.y = a
          }
        } else if (parts.chute[m.index].drogue && !config.sideOnly) {
          tube(0, row.top - 1.2, 0.78, 0.31, canopyColor(m.index, paint), 0.71)
          tube(0, row.top - 1.13, 0.78, 0.08, black, 0.77)
        } else {
          tube(0, row.top - 0.85, 0.56, 0.16, black)
          tube(0, row.top - 0.69, 0.54, 0.49, canopyColor(m.index, paint), 0.47)
          tube(0, row.top - 0.52, 0.54, 0.11, white, 0.51)
          tube(0, row.top - 0.2, 0.48, 0.19, steel, 0.26)
        }
        delete meta.sideIndex
        slot = 'pod'
      }
      if (config.sideOnly || preview) continue
      const pod = p
      if (pod.id === 'pod-pioneer') {
        // Retain the assembly envelope and leave the top 0.85 m for the recovery pack.
        const collar = 0.69
        tube(0, y, 1.05, collar, steel)
        strip(0, y + 0.07, 1.05, collar - 0.14, alloy, 32)
        tube(0, y + 0.04, 1.063, 0.078, paint)
        for (const { geometry, material } of models.create(component, 'Kestrel'))
          part(geometry, material, 0, y + collar).scale.set(1.68, (row.size - 0.85 - collar) / 1.32, 1.68)
      } else if (pod.probe) {
        tube(0, y, 1.05, 1.45 * pod.length, white)
        tube(0, y + pod.length, 1.06, 0.32, paint)
        part(new T.SphereGeometry(1.05, 48, 32, 0, tau, 0, Math.PI / 2), white, 0, y + 1.45 * pod.length)
        y += 1.45 * pod.length + 1.05
      } else {
        const h = pod.length
        tube(0, y, 1.06, 0.22, black)
        tube(0, y + 0.22, 1.055, 0.06, alloy)
        const sill = y + 0.28 + 1.13 * h
        if (pod.id === 'pod-scout') {
          tube(0, y + 0.55, 1.039, 0.068, paint, 1.033)
          tube(0, sill - 0.058, 0.909, 0.058, silver, 0.895)
          for (let i = 0; i < 8; i++) {
            const a = ((i + 0.5) * tau) / 8
            const seam = box(0.958 * Math.sin(a), y + 1.074, 0.958 * Math.cos(a), 0.016, 0.565, 0.015, silver)
            seam.rotation.set(-0.194, a, 0, 'YXZ')
          }
        }
        profile(y + 0.28, white, [
          [1.05, 0],
          [1.05, 0.1 * h],
          [1.01, 0.52 * h],
          [0.89, 1.13 * h],
        ])
        tube(0, sill, 0.89, 0.54 * h, black, 0.75)
        for (let i = -2; i <= 2; i++) {
          const a = i * 0.57
          const pane = (
            angle: number,
            span: number,
            bottom: number,
            top: number,
            offset: number,
            color: Finish,
          ) => {
            const r = (t: number) => 0.89 - 0.14 * t + offset
            part(
              new T.CylinderGeometry(
                r(top),
                r(bottom),
                0.54 * h * (top - bottom),
                10,
                1,
                true,
                a + angle - span / 2,
                span,
              ),
              color,
              0,
              sill + 0.27 * h * (top + bottom),
            )
          }
          pane(0, 0.469, 0.082, 0.91, 0.004, steel)
          pane(0, 0.414, 0.136, 0.86, 0.009, glass)
          pane(-0.115, 0.057, 0.146, 0.85, 0.012, '#59768c')
          pane(0.036, 0.323, 0.79, 0.852, 0.012, '#87a3b6')
        }
        for (let i = 0; i < 12; i++) {
          const a = ((i + 0.5) * tau) / 12
          box(1.045 * Math.sin(a), y + 0.408, 1.045 * Math.cos(a), 0.062, 0.094, 0.029, steel).rotation.y = a
        }
        const hatch = box(0, y + 0.28 + 0.52 * h, -1.013, 0.55, 0.78 * h, 0.068, alloy)
        hatch.rotation.x = 0.124 / h
        box(0, hatch.position.y, -1.056, 0.478, 0.712 * h, 0.042, white).rotation.x = 0.124 / h
        box(0.13, hatch.position.y - 0.12, -1.11, 0.132, 0.036, 0.045, paint)
        y += 0.28 + 1.67 * h
        profile(y, white, [
          [0.75, 0],
          [0.718, 0.139],
          [0.602, 0.48],
          [0.43, 0.87],
        ])
        tube(0, y + 0.87, 0.43, 0.24, paint, 0.3)
        tube(0, y + 1.11, 0.31, 0.17, black, 0.25)
        profile(y + 1.28, white, [
          [0.25, 0],
          [0.17, 0.24],
          [0.078, 0.415],
          [0.04, 0.44],
          [0, 0.44],
        ])
        y += 1.72
      }
    }
    mountedParts(row)
  }
  for (const { a, b, path } of preview ? [] : pipePaths(config, count)) {
    slot = 'tank'
    meta = { node: a.i, sideIndex: a.j < 0 ? undefined : a.j, rank: Math.max(a.rank, b.rank) }
    const [start, end] = path.map((p) => new T.Vector3(p.x, p.y, p.z))
    const delta = end.clone().sub(start)
    const mid = start.clone().lerp(end, 0.5)
    const pipe = part(new T.CylinderGeometry(0.068, 0.068, delta.length(), 10), steel, mid.x, mid.y, mid.z)
    pipe.quaternion.setFromUnitVectors(up, delta.normalize())
    box(start.x, start.y, start.z, 0.36, 0.38, 0.34, black)
    const tip = start.clone().lerp(end, 0.65)
    part(new T.ConeGeometry(0.16, 0.36, 12), '#66e9cb', tip.x, tip.y, tip.z).quaternion.copy(pipe.quaternion)
  }
  const y = layout.height
  // Combine fixed geometry while retaining the raycast slot and separation side.
  const batches = new Map<string, RocketPiece[]>()
  for (const piece of body.children) {
    if (!(piece instanceof RocketPiece)) continue
    const slot = piece.userData.slot
    if (slot === 'utility' || slot === 'fins' || !piece.geometry.index) continue
    const k = [
      slot,
      piece.userData.node,
      piece.userData.sideIndex,
      piece.userData.branchEngine,
      piece.userData.side,
      piece.material.id,
    ].join(':')
    const batch = batches.get(k) ?? []
    batch.push(piece)
    batches.set(k, batch)
  }
  for (const batch of batches.values()) {
    if (batch.length < 2) continue
    const geometry = mergeGeometries(
      batch.map((piece) => {
        piece.updateMatrix()
        return piece.geometry.applyMatrix4(piece.matrix)
      }),
    )
    const grouped = new RocketPiece(geometry, batch[0].material, batch[0].userData)
    for (const piece of batch) {
      piece.removeFromParent()
      piece.geometry.dispose()
    }
    body.add(grouped)
  }

  const root = new T.Group()
  const heightOffset = y / 2
  const flames = []
  for (const { position, radius, radial } of nozzles) {
    const plume = Object.assign(exhaust(radius), {
      userData: { radial, liner: required(liners.get(radial)) },
    })
    plume.position.copy(position)
    plume.position.y -= heightOffset
    plume.visible = false
    root.add(plume)
    flames.push(plume)
  }
  body.position.y = -heightOffset
  root.add(body)
  for (const { jet } of jets) root.add(jet)
  return { root, body, models, height: y, flames, jets, layout }
}

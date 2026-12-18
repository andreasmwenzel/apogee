import { pads } from '../cooperative/pads.ts'
import type { Paint } from './palette.ts'
import { isDrawable } from './resources.ts'
import type { Flight } from '../flight/sim.ts'
import type { Camera } from './scene.ts'
import type { Pose, Ground } from './eva-motion.ts'
import type { astronaut } from './astronaut.ts'
import type { spaceport } from './spaceport.ts'
import type { rocket } from './rocket.ts'
import { required } from '../required.ts'
import * as T from 'three'
import { egress, liftPose } from './crew-lift.ts'
import { clearing, valleyFloor, terraGround, seaLevel, terraSites } from '../world/terra.ts'
import { liftX, padVehicle } from '../world/spaceport.ts'
import { random } from './worlds.ts'
import { clamp, tau } from '../flight/orbital-math.ts'

type Point2 = { x: number; z: number }
type Site = Point2 & { id: string; kind: string }
interface CrewView {
  f: Flight
  cam: Camera
  camera: T.PerspectiveCamera
  crew: ReturnType<typeof astronaut>
  port: ReturnType<typeof spaceport>
  ship: ReturnType<typeof rocket>
  aim: T.Vector3
  range: number
  elevation: number
  deckHeight: number
  pose: Pose
  evaZoom: number
  jumpFocus: number
}

const { sin, cos, hypot } = Math
const smooth = T.MathUtils.smoothstep

// Keep the high-resolution grid on the same two-metre lattice as the
// observer travels. Only the distant samples spread out toward the horizon.
function terrain(scene: T.Object3D, map: T.Texture, height: Ground) {
  const n = 168
  const geom = new T.PlaneGeometry(1, 1, n, n).rotateX(-Math.PI / 2)
  const { position, uv } = geom.attributes
  const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
  geom.setAttribute('color', colors)
  const ground = new T.Mesh(geom, new T.MeshLambertMaterial({ map, vertexColors: true }))
  ground.receiveShadow = true
  // The water shares the ground lattice so shallows follow the beach.
  const sea = geom.clone()
  const surface = sea.attributes.position
  const tint = sea.attributes.color
  const deep = new T.Color(0x186b91),
    shallow = new T.Color(0x39bbc2),
    foam = new T.Color(0xc3f5ed)
  const color = new T.Color()
  const water = new T.Mesh(sea, new T.MeshPhongMaterial({ vertexColors: true, shininess: 54 }))
  water.receiveShadow = true
  scene.add(ground, water)
  const step = (i: number) => 2 * i + Math.sign(i) * Math.max(0, Math.abs(i) - 56) ** 2
  // Mirror only the outer grass margin. The five painted paths never repeat.
  function texturePosition(x: number) {
    const d = Math.abs(x)
    const edge = d <= 196 ? d : 104 + Math.abs(((d - 196) % 184) - 92)
    return 0.5 + (Math.sign(x) * edge) / 400
  }
  let lastX: number, lastZ: number
  return (x: number, z: number) => {
    const cx = Math.round(x / 40) * 40,
      cz = Math.round(z / 40) * 40
    if (cx === lastX && cz === lastZ) return
    lastX = cx
    lastZ = cz
    ground.position.set(cx, 0, cz)
    water.position.set(cx, seaLevel, cz)
    for (let i = 0; i < position.count; i++) {
      const dx = step((i % (n + 1)) - n / 2)
      const dz = step(Math.floor(i / (n + 1)) - n / 2)
      const px = cx + dx,
        pz = cz + dz
      const y = height(px, pz)
      position.setXYZ(i, dx, y, dz)
      surface.setXYZ(i, dx, 0, dz)
      const depth = seaLevel - y
      color
        .copy(shallow)
        .lerp(deep, smooth(depth, 0, 2.2))
        .lerp(foam, 1 - smooth(depth, 0, 0.45))
      color.multiplyScalar(1 + 0.055 * sin(2.1 * pz + sin(px * 0.45)))
      tint.setXYZ(i, color.r, color.g, color.b)
      uv.setXY(i, texturePosition(px), 1 - texturePosition(pz))
      const beach = 1 - smooth(y, seaLevel + 0.15, seaLevel + 3.4)
      const ridge = smooth(y, 15, 54)
      colors.setXYZ(
        i,
        1 + 1.5 * beach + 0.4 * ridge,
        1 + 0.38 * beach - 0.16 * ridge,
        1 + 0.76 * beach + 1.65 * ridge,
      )
    }
    for (const attr of [position, uv, colors, surface, tint]) attr.needsUpdate = true
    geom.computeVertexNormals()
    geom.computeBoundingSphere()
    sea.computeBoundingSphere()
  }
}

// Broad and fine layers give each meadow a distinct color and a worn route to the instruments.
function meadow(scene: T.Object3D, sites: Site[], rng: () => number, height: Ground) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const g = required(canvas.getContext('2d')),
    scale = canvas.width / 400
  g.scale(scale, scale)
  g.translate(200, 200)
  g.fillStyle = '#8aa656'
  g.fillRect(-200, -200, 400, 400)
  function dots(n: number, r: number, colors: string[]) {
    for (let i = 0; i < n; i++) {
      const x = 400 * rng() - 200,
        z = 400 * rng() - 200
      g.fillStyle = colors[i % colors.length]
      g.beginPath()
      g.ellipse(x, z, r * (0.2 + rng()), r * (0.1 + 0.45 * rng()), -0.4, 0, tau)
      g.fill()
    }
  }
  dots(5200, 7, ['#497d5340', '#f6c54f3a', '#3a796146'])
  dots(14000, 1.3, ['#794a2218', '#fbe88e28', '#2b59561d'])
  const routes: [number, number][] = []
  g.lineCap = g.lineJoin = 'round'
  for (const site of sites) {
    const { x, z } = site
    const route: [number, number][] = []
    g.beginPath()
    for (let i = 0; i <= 36; i++) {
      const t = i / 36,
        bend = 0.103 * sin(t * tau)
      const px = t * x - z * bend,
        pz = t * z + x * bend
      g.lineTo(px, pz)
      route.push([px, pz])
    }
    routes.push(...route)
    for (const [width, color] of [
      [3.1, '#dcc48a42'],
      [2.3, '#ddb7796e'],
      [1.65, '#ceab78cc'],
    ] as const) {
      g.lineWidth = width
      g.strokeStyle = color
      g.stroke()
    }
  }
  dots(65000, 0.34, ['#4d4d351e', '#fff4aa30', '#2d5d4a23'])
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return { routes, updateGround: terrain(scene, map, height) }
}

// Batch the foliage by primitive so the forest has a fixed draw-call cost.
function scatter(
  scene: T.Object3D,
  sites: Site[],
  routes: [number, number][],
  rng: () => number,
  height: Ground,
  clear: Ground,
  center?: Point2,
) {
  const boxes = new T.BoxGeometry(),
    pine = new T.ConeGeometry(1, 1, 8),
    stone = new T.DodecahedronGeometry(1)
  const batches = new Map<T.BufferGeometry, [T.Matrix4, T.Color][]>()
  const shape = new T.Object3D()
  function put(
    geom: T.BufferGeometry,
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    turn = 0,
  ) {
    shape.position.set(x, y, z)
    shape.scale.set(w, h, d)
    shape.rotation.y = turn
    shape.updateMatrix()
    const batch = batches.get(geom) ?? []
    batch.push([shape.matrix.clone(), new T.Color(c)])
    batches.set(geom, batch)
  }
  function cedar(x: number, z: number, h: number) {
    const y = height(x, z)
    put(boxes, 0x664532, x, y + h * 0.2, z, 0.045 * h, 0.5 * h, 0.045 * h)
    for (let j = 0; j < 4; j++) {
      const r = h * (0.19 - j * 0.028)
      put(
        pine,
        [0x19554a, 0x236655, 0x398264, 0x58955d][j],
        x,
        y + h * (0.35 + j * 0.15),
        z,
        r,
        h * (0.52 - j * 0.035),
        r,
        rng() * tau,
      )
    }
  }
  const span = center ? tileSize : 344
  for (let i = 0; i < (center ? 104 : 920); i++) {
    const x = span * (rng() - 0.5) + (center?.x ?? 0),
      z = span * (rng() - 0.5) + (center?.z ?? 0)
    if (center && Math.max(Math.abs(x), Math.abs(z)) < 172) continue
    if (
      clear(x, z) < 4 ||
      height(x, z) < -6 ||
      hypot(x, z) < 13 ||
      routes.some(([a, b]) => hypot(x - a, z - b) < 4.4)
    )
      continue
    if (sites.some((site) => hypot(x - site.x, z - site.z) < 10)) continue
    // Leave the launch camera a clear orbit, including the long view on phones.
    if (clear(x, z) < 30 || (!center && z > 0 && Math.abs(x) < z * 0.45)) continue
    if (z < -4 && Math.abs(x) < -z * 0.46 && z > -75) continue
    const cluster = cos(x * 0.093) * sin(z * 0.061)
    if (cluster > -0.04 && rng() < 0.8) cedar(x, z, 3 + 8 * rng() + cluster * 4)
    else {
      const r = 0.12 + 1.25 * rng() ** 2
      put(stone, 0x879289, x, height(x, z), z, r, r * 0.9, r * 1.5, rng() * tau)
    }
  }
  for (const { x, z, kind, id } of sites) {
    if (kind === 'grove') {
      // A crescent leaves the trailhead and marker visible on approach.
      for (let i = 0; i < 11; i++) {
        const a = Math.atan2(x, z) + (i - 5) * 0.38,
          r = 7 + 3 * rng()
        cedar(x + r * sin(a), z + r * cos(a), 10 + 8 * rng())
      }
    }
    if (kind === 'rock') {
      for (let i = 0; i < 12; i++) {
        const a = (tau * i) / 12,
          r = 0.4 + 1.3 * rng()
        const px = x + r * sin(a),
          pz = z + r * cos(a)
        put(
          stone,
          id === 'quartz' ? 0xa3b8c4 : 0x475664,
          px,
          height(px, pz) - 0.1,
          pz,
          0.64,
          1.8 * rng() + 0.38,
          0.72,
          a,
        )
      }
    }
  }
  for (const [geometry, instances] of batches) {
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshLambertMaterial({ flatShading: true }),
      instances.length,
    )
    instances.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  }
}

function landmark(paint: Paint, scene: T.Object3D, site: Site, height: Ground) {
  const { x, z, kind } = site
  const root = new T.Group()
  root.position.set(x, height(x, z), z)
  scene.add(root)
  function add(geometry: T.BufferGeometry, color: T.ColorRepresentation, x: number, y: number, z: number) {
    const obj = new T.Mesh(geometry, new T.MeshPhongMaterial({ color }))
    obj.position.set(x, y, z)
    obj.castShadow = obj.receiveShadow = true
    root.add(obj)
    return obj
  }
  const dark = 0x273954,
    white = 0xf4f5eb
  const box = (
    color: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => add(new T.BoxGeometry(w, h, d), color, x, y, z)
  const mast = kind === 'relay' ? 8 : 3.4
  if (kind === 'relay') {
    add(new T.CylinderGeometry(1.7, 2.2, 1.1, 12), dark, 0, 0.4, 0)
    add(new T.CylinderGeometry(1.5, 1.5, 0.22, 12), paint.primary, 0, 1, 0)
    add(new T.CylinderGeometry(0.35, 0.88, 4.5, 12), white, 0, 3, 0)
    for (let i = 0; i < 4; i++) box(paint.primary, 0, 1.7 + i * 0.72, 0, 1.1 - i * 0.15, 0.23, 1.1 - i * 0.15)
    const dish = add(new T.SphereGeometry(4.5, 36, 10, 0, tau, 0, 0.94), white, 0, 8, 0)
    dish.material.side = T.DoubleSide
    dish.rotation.z = 2.46
    dish.rotation.y = 0.56
    box(dark, -1, 6, 0, 0.15, 3.7, 0.15).rotation.z = 0.68
    add(new T.SphereGeometry(0.35), paint.primary, -2.25, 8.15, 0)
    box(white, 2.8, 1.1, -1.5, 2, 2.4, 2)
    box(dark, 2.8, 2.38, -1.5, 2.1, 0.13, 2.1)
    box(paint.primary, 2.8, 1.66, -1.5, 2.01, 0.18, 2.01)
  }
  box(dark, 0, mast / 2, 0, 0.09, mast, 0.09)
  box(paint.primary, 0.59, mast - 0.45, 0, 1.18, 0.79, 0.045)
  box(white, 0.19, mast - 0.45, 0, 0.14, 0.79, 0.05)
  const light = add(new T.SphereGeometry(0.14, 12, 8), 0xfc5b20, 0, mast + 0.1, 0)
  root.userData.site = site.id
  return { root, light, id: site.id }
}

// Keep small meadow details close to the walker. Seeding each square
// separately keeps flowers in place when the visible area moves.
function meadowDetail(root: T.Object3D, height: Ground, clear: Ground, routes: [number, number][]) {
  const blades = new T.InstancedMesh(new T.ConeGeometry(1, 1, 5), new T.MeshLambertMaterial(), 49 * 49)
  const buds = new T.InstancedMesh(new T.IcosahedronGeometry(1), new T.MeshLambertMaterial(), 49 * 49)
  root.add(blades, buds)
  const shape = new T.Object3D(),
    color = new T.Color()
  function plant(
    mesh: T.InstancedMesh,
    shade: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    shape.position.set(x, y, z)
    shape.scale.set(w, h, d)
    shape.updateMatrix()
    mesh.setMatrixAt(mesh.count, shape.matrix)
    mesh.setColorAt(mesh.count++, color.setHex(shade))
  }
  let lastX: number, lastZ: number
  return (x: number, z: number) => {
    const cx = 8 * Math.round(x / 8),
      cz = 8 * Math.round(z / 8)
    if (lastX === cx && lastZ === cz) return
    lastX = cx
    lastZ = cz
    blades.count = buds.count = 0
    for (let i = cx - 24; i <= cx + 24; i++)
      for (let j = cz - 24; j <= cz + 24; j++) {
        const rng = random(Math.imul(i, 73856093) ^ Math.imul(j, 19349663))
        if (rng() < 0.72) continue
        const px = i + rng(),
          pz = j + rng()
        if (
          clear(px, pz) < 1 ||
          (hypot(px, pz) < 90 && routes.some(([a, b]) => Math.abs(a - px) < 0.92 && Math.abs(b - pz) < 0.92))
        )
          continue
        const y = height(px, pz)
        if (y < seaLevel + 1.2) continue
        const r = 0.08 + 0.16 * rng()
        shape.rotation.y = tau * rng()
        plant(blades, rng() < 0.5 ? 0x779448 : 0x9fa54c, px, y + 0.22 * r, pz, 0.36 * r, r, 0.65 * r)
        if (rng() < 0.21)
          plant(buds, rng() < 0.5 ? 0xffcc52 : 0xfbf1dc, px, y + 0.75 * r, pz, 0.31 * r, 0.29 * r, 0.3 * r)
      }
    for (const mesh of [blades, buds]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}

// Keep only the surrounding nine forest cells. Returning along the same
// route regenerates the same trees without growing the scene indefinitely.
const tileSize = 144
function forest(root: T.Object3D, height: Ground, clear: Ground, discard: (root: T.Object3D) => void) {
  const cells = new Map<string, { group: T.Group; i: number; j: number }>()
  let previousX: number, previousZ: number
  return (x: number, z: number) => {
    const tx = Math.round(x / tileSize),
      tz = Math.round(z / tileSize)
    if (tx === previousX && tz === previousZ) return
    previousX = tx
    previousZ = tz
    for (const [key, { group, i, j }] of cells) {
      if (Math.abs(i - tx) <= 1 && Math.abs(j - tz) <= 1) continue
      discard(group)
      cells.delete(key)
    }
    for (let i = tx - 1; i <= tx + 1; i++)
      for (let j = tz - 1; j <= tz + 1; j++) {
        const key = i + ',' + j
        if (cells.has(key) || (!i && !j)) continue
        const group = new T.Group()
        const rng = random((i * 73856093) ^ (j * 19349663) ^ 1918)
        scatter(group, [], [], rng, height, clear, { x: i * tileSize, z: j * tileSize })
        cells.set(key, { group, i, j })
        root.add(group)
      }
  }
}

// The lattice, trails and forest cells stay in Meridian coordinates. Only
// the visible window follows the vehicle, then the crew.
export function terraLandscape(paint: Paint, discard: (root: T.Object3D) => void, shared = false) {
  const root = new T.Group(),
    rng = random(1918)
  // Keep foreground trees and survey fixtures out of the shared launch view.
  const sites = shared ? [] : terraSites(null)
  const clear: Ground = shared
    ? (x, z) => Math.min(clearing(x, z), Math.max(-x, x - pads[pads.length - 1].x, -z, z - 62) - 12)
    : clearing
  const height: Ground = shared
    ? (x, z) => {
        const ground = valleyFloor(x, z)
        const deck = pads[Math.round(x / pads[1].x)]
        if (!deck || deck.id === 1) return ground
        const blend = clamp((Math.hypot(x - deck.x, z) - 10) / 4)
        return (deck.y - 0.08) * (1 - blend) + ground * blend
      }
    : valleyFloor
  const { routes, updateGround } = meadow(root, sites, rng, height)
  scatter(root, sites, routes, rng, height, clear)
  const updateForest = forest(root, height, clear, discard)
  const updateGrass = meadowDetail(root, height, clear, routes)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const sight = new T.Raycaster()
  function followCrew({
    f,
    cam,
    camera,
    crew,
    port,
    ship,
    aim,
    range,
    elevation,
    deckHeight,
    pose,
    evaZoom,
    jumpFocus,
  }: CrewView) {
    const ride = f.fieldTrip ? egress(f, ship.layout, reduced.matches) : undefined
    const { x, z } = pose
    const progress = ride ? ride.follow : 1
    const lift = ride?.height || 0
    const ground = (x: number, z: number) =>
      terraGround((x - root.position.x) / root.scale.x, z - root.position.z) - deckHeight
    const walking = liftPose(pose, ride)
    crew.root.position.set(walking.x, ground(x, z) + lift, z)
    crew.walk(walking, ground)
    if (lift) {
      port.lift.visible = port.piston.visible = true
      port.lift.position.set(liftX, 0.09 + lift, z)
      port.piston.position.set(liftX, 0.09, z)
      port.piston.scale.y = lift
      const span = (liftX - 1.4) * (1 - smooth(f.t, 0.58, 0.85))
      port.bridge.visible = span > 0
      port.bridge.position.set(liftX - 0.65 - span, 0.09 + lift, z)
      port.bridge.scale.x = span
    }
    aim.copy(crew.root.position)
    aim.y += 1.1 + jumpFocus
    aim.multiplyScalar(progress)
    cam.minTilt = -0.2
    cam.maxTilt = 1.2
    const angle = T.MathUtils.lerp(elevation, 0.175 + clamp(cam.tilt, cam.minTilt, cam.maxTilt), progress)
    const distance = T.MathUtils.lerp(
      range,
      Math.hypot(clamp(4.95 / evaZoom, 2.86, 56), Math.min(pose.cameraRise, 6) * 2.3),
      progress,
    )
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - angle, cam.azimuth).add(aim)
    for (let i = 1; i <= 12; i++) {
      const p = aim.clone().lerp(camera.position, i / 12)
      camera.position.y += (Math.max(0, ground(p.x, p.z) + 0.46 - p.y) * 12) / i
    }
    // Keep the crew visible with the camera behind a tank, the tower or the rocket.
    if (progress === 1) {
      port.site.updateMatrixWorld()
      ship.root.updateMatrixWorld()
      sight.set(aim, camera.position.clone().sub(aim).normalize())
      sight.far = camera.position.distanceTo(aim)
      const obstacles: T.Object3D[] = port.site.visible ? [port.tower, port.yard] : []
      if (!f.fieldTrip || padVehicle(f)) obstacles.push(ship.body)
      const hit = sight.intersectObjects(obstacles)[0]
      if (hit)
        camera.position.copy(aim).addScaledVector(sight.ray.direction, Math.max(0.65, hit.distance - 0.25))
    }
  }
  const indicators = sites.map((site) => landmark(paint, root, site, height))
  const camp = landmark(paint, root, { x: 0, z: 0, kind: 'camp', id: 'home' }, terraGround).root
  const flags = indicators.map((i) => i.root)
  let lastFade = 0
  return {
    root,
    followCrew,
    get targets() {
      return camp.visible ? [...flags, camp] : flags
    },
    // The rocks share instanced scenery, so only test the outcrop around each flag.
    outcrops: sites
      .filter((p) => p.kind === 'rock')
      .map(({ x, z, id }) => ({
        id,
        box: new T.Box3(
          new T.Vector3(x - 2, height(x, z) - 0.2, z - 2),
          new T.Vector3(x + 2, height(x, z) + 1.45, z + 2),
        ),
      })),
    update(findings: string[] | undefined, fade: number, showCamp: boolean, walk: Point2 | undefined) {
      const x = ((walk?.x ?? 0) - root.position.x) / root.scale.x
      const z = (walk?.z ?? 0) - root.position.z
      updateGround(x, z)
      updateForest(x, z)
      updateGrass(x, z)
      camp.visible = showCamp
      if (lastFade !== fade || fade > 0) {
        root.traverse((node) => {
          if (!isDrawable(node)) return
          const { material } = node
          if (Array.isArray(material)) return
          material.transparent = fade > 0
          material.opacity = 1 - fade
        })
        lastFade = fade
      }
      for (const { id, light } of indicators)
        light.material.emissive.setHex(findings?.includes(id) ? 0x0affe1 : 0xff7122)
    },
  }
}

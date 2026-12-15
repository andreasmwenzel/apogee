import * as T from 'three'
import { egress } from './crew-lift.js'
import { apronRadius, liftX, padVehicle } from '../world/spaceport.js'
import { random } from './worlds.js'
import { clamp, tau } from '../flight/orbital-math.js'

const { sin, cos, hypot } = Math
const smooth = T.MathUtils.smoothstep

// The same continuous field positions the terrain, tree roots, crew and camera.
function clearing(x, z) {
  const yard = Math.max(Math.abs(x + 29) - 12, Math.abs(z) - 16)
  const road = Math.max(Math.abs(x + 14) - 6, Math.abs(z) - 3)
  return Math.min(hypot(x, z) - apronRadius, yard, road)
}

function valleyHeight(x, z) {
  const valley =
    3.3 * sin(0.047 * x + 0.5) * sin(0.032 * z) +
    1.2 * cos(0.097 * z + 0.021 * x) +
    0.45 * sin(0.17 * x - 0.073 * z)
  const shore = smooth(-z - 0.28 * x, 86, 180)
  const land = (valley + Math.max(0, Math.abs(x) - 85) * 0.22) * smooth(hypot(x, z), 4, 25)
  // The beach slopes into the water just beyond the walkable patch.
  return Math.max(-6.35, land - shore * 10) - 6 * smooth(-z, 140, 167)
}

function distantCoast(scene, rng) {
  const water = new T.Mesh(
    new T.PlaneGeometry(1600, 1600),
    new T.MeshPhongMaterial({ color: 0x269da9, shininess: 54 }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.y = -6.8
  scene.add(water)
  for (let layer = 0; layer < 2; layer++) {
    const positions = [],
      colors = [],
      faces = []
    for (let i = 0; i <= 320; i++) {
      const a = (i * tau) / 320
      const r = 285 + layer * 92 + 21 * sin(11 * a)
      const gap = smooth(Math.abs(sin(a - 0.19)), 0.1, 0.82)
      const peak =
        10 +
        gap * (34 + layer * 30 + 19 * sin(7 * a + layer) + 15 * cos(19 * a) + 18 * rng() + 7 * cos(37 * a))
      for (let j = 0; j <= 5; j++) {
        const t = j / 5,
          d = r + 90 * t + 12 * rng(),
          h = t * (peak + 6 * rng()) - 11
        positions.push(d * sin(a), h, -d * cos(a))
        const c = new T.Color(layer ? 0x65748d : 0x477479)
          .lerp(new T.Color(0xfff9e6), smooth(h, 66, 88))
          .multiplyScalar(0.8 + 0.35 * rng())
        colors.push(c.r, c.g, c.b)
        const n = positions.length / 3 - 1
        if (i && j) faces.push(n - 7, n - 6, n, n - 7, n, n - 1)
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setIndex(faces)
    geometry.computeVertexNormals()
    scene.add(
      new T.Mesh(
        geometry,
        new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true }),
      ),
    )
  }
}

// Broad and fine layers give each meadow a distinct color and a worn route to the instruments.
function meadow(scene, sites, rng, height) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const g = canvas.getContext('2d'),
    scale = canvas.width / 400
  g.scale(scale, scale)
  g.translate(200, 200)
  g.fillStyle = '#8aa656'
  g.fillRect(-200, -200, 400, 400)
  function dots(n, r, colors) {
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
  const routes = []
  g.lineCap = g.lineJoin = 'round'
  for (const site of sites) {
    const { x, z } = site
    const route = []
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
    ]) {
      g.lineWidth = width
      g.strokeStyle = color
      g.stroke()
    }
  }
  dots(65000, 0.34, ['#4d4d351e', '#fff4aa30', '#2d5d4a23'])
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const geom = new T.PlaneGeometry(400, 400, 196, 196)
  geom.rotateX(-Math.PI / 2)
  const p = geom.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)))
  geom.computeVertexNormals()
  const ground = new T.Mesh(geom, new T.MeshLambertMaterial({ map }))
  ground.receiveShadow = true
  scene.add(ground)
  return routes
}

// Batch the foliage by primitive so the forest has a fixed draw-call cost.
function scatter(scene, sites, routes, rng, height, clear) {
  const boxes = new T.BoxGeometry(),
    pine = new T.ConeGeometry(1, 1, 8),
    stone = new T.DodecahedronGeometry(1)
  const batches = new Map()
  const shape = new T.Object3D()
  function put(geom, c, x, y, z, w, h, d, turn = 0) {
    shape.position.set(x, y, z)
    shape.scale.set(w, h, d)
    shape.rotation.y = turn
    shape.updateMatrix()
    if (!batches.has(geom)) batches.set(geom, [])
    batches.get(geom).push([shape.matrix.clone(), new T.Color(c)])
  }
  function cedar(x, z, h) {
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
  for (let i = 0; i < 920; i++) {
    const x = 345 * rng() - 172,
      z = 345 * rng() - 172
    if (
      clear(x, z) < 4 ||
      height(x, z) < -6 ||
      hypot(x, z) < 13 ||
      routes.some(([a, b]) => hypot(x - a, z - b) < 4.4)
    )
      continue
    if (sites.some((site) => hypot(x - site.x, z - site.z) < 10)) continue
    // Leave the launch camera a clear orbit, including the long view on phones.
    if (clear(x, z) < 30 || (z > 0 && Math.abs(x) < z * 0.45)) continue
    if (z < -4 && Math.abs(x) < -z * 0.46 && z > -75) continue
    const cluster = cos(x * 0.093) * sin(z * 0.061)
    if (cluster > -0.04 && rng() < 0.8) cedar(x, z, 3 + 8 * rng() + cluster * 4)
    else {
      const r = 0.12 + 1.25 * rng() ** 2
      put(stone, 0x879289, x, height(x, z), z, r, r * 0.9, r * 1.5, rng() * tau)
    }
  }
  for (let i = 0; i < 5600; i++) {
    const x = rng() * 200 - 100,
      z = rng() * 200 - 100,
      y = height(x, z)
    if (clear(x, z) < 1 || routes.some(([a, b]) => Math.abs(a - x) < 0.9 && Math.abs(b - z) < 0.9)) continue
    const r = 0.08 + 0.17 * rng()
    put(pine, i % 2 ? 0x779448 : 0x9fa54c, x, y + 0.29 * r, z, 0.3 * r, r, 0.6 * r, rng() * tau)
    if (i % 5 === 0) put(stone, i % 10 ? 0xffcc52 : 0xfbf1dc, x, y + 0.81 * r, z, 0.31 * r, 0.29 * r, 0.3 * r)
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

function landmark(scene, site, height) {
  const { x, z, kind } = site
  const root = new T.Group()
  root.position.set(x, height(x, z), z)
  scene.add(root)
  function add(geometry, color, x, y, z) {
    const obj = new T.Mesh(geometry, new T.MeshPhongMaterial({ color }))
    obj.position.set(x, y, z)
    obj.castShadow = obj.receiveShadow = true
    root.add(obj)
    return obj
  }
  const dark = 0x273954,
    white = 0xf4f5eb,
    orange = 0xfc5b20
  const box = (color, x, y, z, w, h, d) => add(new T.BoxGeometry(w, h, d), color, x, y, z)
  const mast = kind === 'relay' ? 8 : 3.4
  if (kind === 'relay') {
    add(new T.CylinderGeometry(1.7, 2.2, 1.1, 12), dark, 0, 0.4, 0)
    add(new T.CylinderGeometry(1.5, 1.5, 0.22, 12), orange, 0, 1, 0)
    add(new T.CylinderGeometry(0.35, 0.88, 4.5, 12), white, 0, 3, 0)
    for (let i = 0; i < 4; i++) box(orange, 0, 1.7 + i * 0.72, 0, 1.1 - i * 0.15, 0.23, 1.1 - i * 0.15)
    const dish = add(new T.SphereGeometry(4.5, 36, 10, 0, tau, 0, 0.94), white, 0, 8, 0)
    dish.material.side = T.DoubleSide
    dish.rotation.z = 2.46
    dish.rotation.y = 0.56
    box(dark, -1, 6, 0, 0.15, 3.7, 0.15).rotation.z = 0.68
    add(new T.SphereGeometry(0.35), orange, -2.25, 8.15, 0)
    box(white, 2.8, 1.1, -1.5, 2, 2.4, 2)
    box(dark, 2.8, 2.38, -1.5, 2.1, 0.13, 2.1)
    box(orange, 2.8, 1.66, -1.5, 2.01, 0.18, 2.01)
  }
  box(dark, 0, mast / 2, 0, 0.09, mast, 0.09)
  box(orange, 0.59, mast - 0.45, 0, 1.18, 0.79, 0.045)
  box(white, 0.19, mast - 0.45, 0, 0.14, 0.79, 0.05)
  const light = add(new T.SphereGeometry(0.14, 12, 8), orange, 0, mast + 0.1, 0)
  return (found) => {
    light.material.emissive.setHex(found ? 0x0affe1 : 0xff7122)
  }
}

// The launch camera, ascent and EVA share this patch and its five trails.
// Recovery fields are centred on the landing point instead.
export function terraLandscape(sites, pad) {
  const root = new T.Group(),
    rng = random(1918)
  const clear = (x, z) => (pad ? clearing(x - pad.x, z - pad.z) : Infinity)
  function height(x, z) {
    const blend = smooth(clear(x, z), 2, 10)
    return valleyHeight(x, z) * blend - 0.08 * (1 - blend)
  }
  distantCoast(root, rng)
  const paths = meadow(root, sites, rng, height)
  scatter(root, sites, paths, rng, height, clear)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const sight = new T.Raycaster()
  function followCrew({ f, cam, camera, crew, port, ship, aim, range, elevation, deckHeight }) {
    const ride = f.fieldTrip && egress(f, ship.layout, reduced.matches)
    const { x, z, pace, heading } = f.walk
    const progress = ride ? ride.follow : 1
    const lift = ride?.height || 0
    const ground = (x, z) => {
      const r = pad ? Math.hypot(x - pad.x, z - pad.z) : Infinity
      return (r <= 5.5 ? 0.09 : r <= apronRadius ? 0.02 : height(x, z)) - deckHeight
    }
    crew.root.position.set(ride ? ride.x : x, ground(x, z) + lift, z)
    const crossing = ride && ride.step < 1
    crew.walk(
      crossing ? ride.step * tau : pace,
      crossing ? Math.PI / 2 : heading || 0,
      Math.min(1, cam.ease * 1.6),
    )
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
    aim.y += 1.25
    aim.multiplyScalar(progress)
    cam.minTilt = -0.2
    cam.maxTilt = 1.2
    const angle = T.MathUtils.lerp(elevation, 0.14 + clamp(cam.tilt, cam.minTilt, cam.maxTilt), progress)
    const distance = T.MathUtils.lerp(range, clamp(9.2 / cam.zoom, 4, 55), progress)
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
      const obstacles = pad ? [port.tower, port.yard] : []
      if (!f.fieldTrip || padVehicle(f)) obstacles.push(ship.body)
      const hit = sight.intersectObjects(obstacles)[0]
      if (hit)
        camera.position.copy(aim).addScaledVector(sight.ray.direction, Math.max(0.65, hit.distance - 0.25))
    }
  }
  const indicators = sites.map((site) => landmark(root, site, height))
  let lastFade = 0
  return {
    root,
    followCrew,
    update(findings, fade) {
      if (lastFade !== fade) {
        root.traverse(({ material }) => {
          if (!material) return
          material.transparent = fade > 0
          material.opacity = 1 - fade
        })
        lastFade = fade
      }
      for (let i = 0; i < sites.length; i++) indicators[i](findings?.includes(sites[i].id))
    },
  }
}

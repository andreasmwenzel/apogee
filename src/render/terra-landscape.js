import * as T from 'three'
import { astronaut } from './hardware.js'
import { rocket } from './rocket.js'
import { terraSites } from '../world/terra.js'
import { random } from './worlds.js'
import { clamp, tau } from '../flight/orbital-math.js'

const { sin, cos, hypot } = Math
const smooth = T.MathUtils.smoothstep

// The same continuous field positions the terrain, tree roots, crew and camera.
function height(x, z) {
  const valley =
    3.3 * sin(0.047 * x + 0.5) * sin(0.032 * z) +
    1.2 * cos(0.097 * z + 0.021 * x) +
    0.45 * sin(0.17 * x - 0.073 * z)
  const shore = smooth(-z - 0.28 * x, 86, 180)
  const land = (valley + Math.max(0, Math.abs(x) - 85) * 0.22) * smooth(hypot(x, z), 4, 25)
  // The beach slopes into the water just beyond the walkable patch.
  return Math.max(-6.35, land - shore * 10) - 6 * smooth(-z, 140, 167)
}

function sky(scene) {
  const dome = new T.Mesh(
    new T.SphereGeometry(900, 40, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
   varying vec3 ray;
   void main(){
    ray=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
      fragmentShader: `
   varying vec3 ray;
   float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
   float noise(vec2 p){
    vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
   }
   void main(){
    vec3 r=normalize(ray),s=normalize(vec3(.46,.32,-1.));
    float h=max(0.,r.y),l=max(0.,dot(r,s));
    vec3 base=mix(vec3(.93,.80,.64),vec3(.14,.46,.86),smoothstep(-.04,.36,h));
    base=mix(base,vec3(.025,.14,.44),smoothstep(.21,.88,h));
    vec2 p=2.8*r.xz/(.06+h);
    float cloud=noise(p)*.52+noise(p*2.2)*.26+noise(p*4.1)*.14+noise(p*9.)*.08;
    base=mix(base,mix(vec3(.61,.72,.82),vec3(1.,.95,.87),smoothstep(.5,.76,cloud)),
        .9*smoothstep(.035,.2,h)*smoothstep(.49,.64,cloud));
    base+=vec3(1.,.60,.29)*(.47*pow(l,15.)+.75*pow(l,130.)+2.*smoothstep(.99972,.99983,l));
    gl_FragColor=vec4(base,1.);
    #include <colorspace_fragment>
   }`,
    }),
  )
  scene.add(dome)
  return dome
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
function meadow(scene, sites, rng) {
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
function scatter(scene, sites, routes, rng) {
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
    if (height(x, z) < -6 || hypot(x, z) < 13 || routes.some(([a, b]) => hypot(x - a, z - b) < 4.4)) continue
    if (sites.some((site) => hypot(x - site.x, z - site.z) < 10)) continue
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
    if (routes.some(([a, b]) => Math.abs(a - x) < 0.9 && Math.abs(b - z) < 0.9)) continue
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

function landmark(scene, site) {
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

export function terraLandscape(f) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(51, 1, 0.07, 1300)
  const sites = terraSites(f),
    rng = random(1918)
  scene.fog = new T.FogExp2(0xc9dbe4, 0.0035)
  const dome = sky(scene)
  distantCoast(scene, rng)
  const paths = meadow(scene, sites, rng)
  scatter(scene, sites, paths, rng)
  const indicators = sites.map((site) => landmark(scene, site))
  const crew = astronaut()
  scene.add(crew.root, new T.HemisphereLight(0xe8f4ff, 0x8b9777, 1.78))
  const sun = new T.DirectionalLight(0xffe2a4, 2.53)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -26, right: 26, bottom: -26, top: 26, near: 1, far: 174 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.032
  sun.shadow.bias = -0.00016
  scene.add(sun, sun.target)
  let shipHeight = 0
  if (!f.fieldTrip) {
    const ship = rocket(f.config, f.capsule ? 0 : f.stages.length)
    shipHeight = ship.height
    ship.root.position.y = shipHeight / 2
    for (const part of ship.body.children) part.castShadow = part.receiveShadow = true
    scene.add(ship.root)
  }
  function render(renderer, cam, w, h) {
    const { x, z, pace, heading } = f.eva ? f.walk : { x: 0, z: 0 }
    crew.root.visible = !!f.eva
    crew.root.position.set(x, height(x, z), z)
    if (f.eva) crew.walk(pace, heading || 0, Math.min(1, cam.ease * 1.6))
    for (let i = 0; i < sites.length; i++) indicators[i](f.findings?.includes(sites[i].id))
    const focus = crew.root.position.clone()
    focus.y += f.eva ? 1.39 : Math.max(1.5, shipHeight * 0.45)
    cam.minTilt = -0.21
    cam.maxTilt = 1.17
    const elevation = 0.19 + clamp(cam.tilt, cam.minTilt, cam.maxTilt)
    const range = clamp((f.eva ? 5.7 : Math.max(9, shipHeight * 1.5)) / cam.zoom, 3, 56)
    camera.position.setFromSphericalCoords(range, Math.PI / 2 - elevation, cam.azimuth).add(focus)
    for (let i = 1; i <= 9; i++) {
      const p = focus.clone().lerp(camera.position, i / 9)
      camera.position.y += (Math.max(0, height(p.x, p.z) + 0.46 - p.y) * 9) / i
    }
    camera.aspect = w / h
    camera.lookAt(focus)
    camera.updateProjectionMatrix()
    dome.position.copy(camera.position)
    sun.target.position.copy(focus)
    sun.position.copy(focus).add(new T.Vector3(38, 49, -68))
    renderer.render(scene, camera)
  }
  return {
    scene,
    render,
    dispose() {
      sun.shadow.dispose()
    },
  }
}

import { metal, type Paint } from '../render/palette.ts'
import { disposeMissionScene } from '../campaign/dispose.ts'
import type { Approach, Alignment } from './flight.ts'
import { required } from '../required.ts'
import { renderScale } from '../render/render-scale.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random, terra } from '../render/worlds.ts'

const tau = 2 * Math.PI

type Finish = T.Material | number | string
type Port = Approach['port']

function texture(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(required(canvas.getContext('2d')))
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// Bake the many fixed ribs, cables and bolts into one mesh per material.
function structure(group: T.Group) {
  const batches = new Map<Finish, T.BufferGeometry[]>()
  function part(material: Finish, g: T.BufferGeometry, x: number, y: number, z: number, angle = 0) {
    const batch = batches.get(material) ?? []
    batches.set(material, batch)
    batch.push(g.rotateZ(angle).translate(x, y, z))
  }
  function box(
    material: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle?: number,
  ) {
    part(material, new T.BoxGeometry(w, h, d), x, y, z, angle)
  }
  function axial(
    material: Finish,
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
    ends = r,
    n = 32,
  ) {
    part(material, new T.CylinderGeometry(ends, r, len, n).rotateX(Math.PI / 2), x, y, z)
  }
  function strut(material: Finish, a: T.Vector3Tuple, b: T.Vector3Tuple, r: number) {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b)
    const center = p.clone().lerp(q, 0.5)
    const g = new T.CylinderGeometry(r, r, p.distanceTo(q), 6)
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize())
    part(material, g.applyQuaternion(rotation), center.x, center.y, center.z)
  }
  function build() {
    for (const [key, geometries] of batches) {
      const mat = key instanceof T.Material ? key : new T.MeshPhongMaterial({ color: key, shininess: 28 })
      const mesh = new T.Mesh(mergeGeometries(geometries), mat)
      group.add(mesh)
    }
  }
  return { box, axial, strut, part, build }
}

const shell = 0xd2d8d7,
  titanium = metal.titanium,
  graphite = 0x273547,
  black = 0x0e1929,
  gold = 0xd98932
function station(paint: Paint, port: Port) {
  const base = new T.Group()
  const { box, axial, strut, part, build } = structure(base)
  const windows = new T.MeshBasicMaterial({ color: 0xffefc1 })
  const panels = new T.MeshPhongMaterial({
    map: texture(512, 1024, (g) => {
      g.fillStyle = '#a99274'
      g.fillRect(0, 0, 512, 1024)
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 32; j++) {
          g.fillStyle = ['#183474', '#254992', '#253878', '#344684'][(i * 17 + j * 23) % 4]
          g.fillRect(i * 32, j * 32, 31, 31)
          g.fillStyle = '#899ccb88'
          g.fillRect(i * 32 + 15, j * 32, 1, 31)
        }
      for (let j = 0; j < 8; j++) {
        g.fillStyle = '#d5af7a'
        g.fillRect(0, j * 128, 512, 3)
      }
    }),
    shininess: 40,
    specular: 0x97a9ba,
  })

  // The pressurised spine and service modules stand behind the rotating collar.
  axial(graphite, 0, 0, -11, 3.85, 9)
  axial(shell, 0, 0, -7, 3.7, 2.8, 2.8)
  axial(titanium, 0, 0, -5.45, 2.82, 0.42)
  axial(graphite, 0, 0, -5.15, 2.5, 0.27)
  for (const r of [1.65, 2, 2.37]) part(titanium, new T.TorusGeometry(r, 0.056, 6, 64), 0, 0, -5)
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    box(i % 2 ? gold : windows, 2 * Math.cos(a), 2 * Math.sin(a), -5, 0.35, 0.13, 0.16, a)
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24,
      c = Math.cos(a),
      s = Math.sin(a)
    box(i % 3 ? shell : titanium, c * 3.85, s * 3.85, -11, 0.33, 0.91, 5.4, a)
    box(black, c * 3.86, s * 3.86, -8, 0.48, 0.76, 0.74, a)
    box(windows, c * 3.86, s * 3.86, -7.61, 0.21, 0.58, 0.05, a)
    strut(titanium, [4 * c, 4 * s, -7.7], [2.5 * c, 2.5 * s, -5], 0.078)
  }
  for (const side of [-1, 1]) {
    const center = side * 8
    for (const y of [-0.87, 0.87])
      for (const z of [-12, -10.35]) box(titanium, side * 18, y, z, 35, 0.16, 0.16)
    for (let i = 2; i < 18; i++) {
      const x = i * side * 2
      strut(shell, [x, i % 2 ? 0.87 : -0.87, -10.35], [x + side * 2, i % 2 ? -0.87 : 0.87, -10.35], 0.095)
      box(titanium, x, 0, -11.2, 0.13, 1.9, 1.82)
    }
    for (const x of [5, 17, 30]) box(graphite, side * x, 0, -11, 1.5, 2.5, 2.6)
    for (const sign of [-1, 1]) {
      box(titanium, side * 3.15, sign * 4.8, -11.9, 1.8, 5, 2.6)
      for (let rib = 0; rib < 9; rib++) {
        box(shell, side * 3.15, sign * (3 + rib * 0.52), -10.55, 2.6, 0.32, 0.28)
      }
      for (let i = 0; i < 3; i++) {
        const x = side * (18.6 + i * 6.6)
        const y = sign * (10 + (i === 1 ? 1 : 0))
        box(black, x, y, -11, 6.34, 16.45, 0.3)
        box(panels, x, y, -10.8, 6.13, 16.2, 0.18)
        for (const dx of [-3.13, 3.13]) box(gold, x + dx, y, -10.74, 0.12, 16.45, 0.14)
        for (const dy of [-8.14, 8.14]) box(titanium, x, y + dy, -10.72, 6.25, 0.16, 0.13)
        box(shell, x, sign * 2, -11, 0.55, 4, 1)
      }
      const cy = sign * 4.4
      box(titanium, center, cy, -12, 1.2, 8, 1.4)
      axial(shell, center, cy, -10, 1.9, 8)
      axial(graphite, center, cy, -5.9, 1.95, 0.7)
      axial(shell, center, cy, -5.2, 1.88, 0.8, 1.25)
      axial(black, center, cy, -4.69, 1.08, 0.28)
      for (let i = 0; i < 10; i++) {
        const a = (i * tau) / 10,
          c = Math.cos(a),
          s = Math.sin(a)
        box(titanium, center + 1.88 * c, cy + 1.88 * s, -9, 0.24, 0.64, 5.5, a)
        box(windows, center + 0.86 * c, cy + 0.86 * s, -4.53, 0.2, 0.34, 0.04, a)
      }
      for (const y of [-0.66, 0, 0.66]) box(paint.primary, center, cy + y, -4.52, 0.88, 0.12, 0.08)
      strut(gold, [center + side * 1.8, cy, -8], [side * 15, 0, -10.5], 0.13)
    }
    const boom = side * 11.7
    box(graphite, boom, side * 5, -13, 1.4, 10, 1.5)
    for (let i = 0; i < 14; i++)
      box(i % 3 ? shell : titanium, boom, side * (1.65 + i * 0.65), -12.2, 2.2, 0.43, 1.2)
    strut(titanium, [boom, side * 10, -13], [boom, side * 14, -13], 0.14)
    const dish = new T.SphereGeometry(2.8, 24, 8, 0, tau, 0, 0.98)
    dish.rotateX(0.9 * side)
    part(shell, dish, boom, side * 12, -14)
    box(gold, boom, side * 14, -12, 0.48, 0.68, 0.46)
    strut(shell, [boom, side * 13, -12], [boom, side * 16, -10], 0.046)
    axial(windows, boom, side * 16, -10, 0.092, 0.24)
  }
  build()
  base.rotation.z = port.roll
  base.position.x = -port.arm
  return base
}

function collar(paint: Paint, port: Port) {
  const root = new T.Group()
  const { box, axial, part, build } = structure(root)
  const lights = new T.MeshBasicMaterial({ color: 0x83ffe5 })
  const face = texture(1024, 1024, (g) => {
    const steel = g.createLinearGradient(0, 0, 850, 910)
    steel.addColorStop(0, '#7288a6')
    steel.addColorStop(0.5, '#253348')
    steel.addColorStop(1, '#151e2d')
    g.fillStyle = steel
    g.fillRect(0, 0, 1024, 1024)
    g.translate(512, 512)
    g.strokeStyle = '#536172'
    g.lineWidth = 12
    g.beginPath()
    g.arc(0, 0, 476, 0, tau)
    g.stroke()
    for (let i = 0; i < 48; i++) {
      g.rotate(tau / 48)
      g.fillStyle = i % 4 ? '#86929c' : paint.primary
      g.fillRect(0, -455, 6, i % 4 ? 12 : 29)
    }
    g.fillStyle = '#f4f2e4'
    g.font = 'bold 295px sans-serif'
    g.textAlign = 'center'
    g.fillText(port.name.slice(0, 2), 0, -48)
    g.font = 'bold 46px monospace'
    g.fillStyle = '#95a8b7'
    g.fillText('M E R I D I A N', 0, 242)
    g.fillStyle = paint.primary
    for (let i = -4; i <= 4; i++) g.fillRect(i * 54 - 14, 305, 29, 39)
    g.fillStyle = 'white'
    g.fillRect(-18, -18, 36, 36)
  })
  if (port.arm) {
    box(black, -port.arm / 2, 0, -4.8, port.arm + 1, 2.4, 0.9)
    for (const side of [-1, 1]) box(gold, -port.arm / 2, 1.12 * side, -4.8, port.arm + 1, 0.15, 1.12)
  }
  axial(graphite, 0, 0, -3.58, 2.55, 4.6, 1.85)
  axial(titanium, 0, 0, -1.37, 2, 0.25)
  axial(black, 0, 0, -0.88, 1.67, 0.94)
  axial(shell, 0, 0, -0.62, 1.58, 0.32)
  axial(titanium, 0, 0, -0.34, 1.3, 0.26)
  axial(graphite, 0, 0, -0.18, 1.15, 0.22)
  part(new T.MeshPhongMaterial({ map: face }), new T.CircleGeometry(0.989, 64), 0, 0, -0.045)
  for (const r of [0.99, 1.16, 1.65])
    part(r === 1.16 ? shell : black, new T.TorusGeometry(r, 0.052, 8, 72), 0, 0, -0.07)
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48,
      c = Math.cos(a),
      s = Math.sin(a)
    const radial = (r: number, z: number, w: number, h: number, d: number, color: Finish) =>
      box(color, c * r, s * r, z, w, h, d, a)
    radial(1.4, -0.36, 0.34, 0.16, 0.24, i % 4 < 2 ? gold : black)
    radial(1.08, -0.036, 0.073, 0.038, 0.038, titanium)
    if (i % 4) continue
    radial(1.87, -1.7, 0.65, 0.52, 1.8, titanium)
    radial(1.99, -0.64, 0.45, 0.45, 0.39, graphite)
    radial(1.99, -0.43, 0.21, 0.29, 0.07, lights)
    radial(1.62, -0.19, 0.26, 0.38, 0.28, shell)
    radial(1.62, -0.041, 0.105, 0.24, 0.038, black)
    if (i % 12 === 0) {
      radial(2.47, -1.67, 0.56, 0.48, 2.7, paint.primary)
      radial(2.47, -0.29, 0.38, 0.32, 0.24, black)
      radial(2.47, -0.151, 0.22, 0.16, 0.08, lights)
    }
  }
  build()
  return { root, lights }
}

// The collar face is the origin. The spine extends along local -Z.
export function meridian(paint: Paint, port: Port) {
  const group = new T.Group()
  const base = station(paint, port)
  const { root, lights } = collar(paint, port)
  group.add(base, root)
  return { group, root, lights }
}

function vista(scene: T.Scene, night: boolean) {
  const seed = random(62)
  const stars = [],
    tints = []
  for (let i = 0; i < 5200; i++) {
    stars.push((seed() - 0.5) * 4900, (seed() - 0.5) * 2450, -1800)
    const intensity = 0.08 + 0.88 * seed() ** 5
    tints.push(intensity * 0.78, intensity * 0.95, intensity)
  }
  scene.add(
    new T.Points(
      new T.BufferGeometry()
        .setAttribute('position', new T.Float32BufferAttribute(stars, 3))
        .setAttribute('color', new T.Float32BufferAttribute(tints, 3)),
      new T.PointsMaterial({ size: 1.45, sizeAttenuation: false, vertexColors: true }),
    ),
  )
  const map = new T.Texture(terra)
  if (terra?.complete) map.needsUpdate = true
  const earth = new T.Mesh(
    new T.SphereGeometry(690, 128, 64),
    new T.ShaderMaterial({
      uniforms: { terrain: { value: map }, night: { value: night } },
      vertexShader: `
      varying vec2 tex;
      varying vec3 n,eye;
      void main(){
        tex=uv;
        n=normalMatrix*normal;
        vec4 v=modelViewMatrix*vec4(position,1.);
        eye=-v.xyz;
        gl_Position=projectionMatrix*v;
      }`,
      fragmentShader: `
      varying vec2 tex;
      varying vec3 n,eye;
      uniform sampler2D terrain;
      uniform bool night;
      void main(){
        vec3 col=texture2D(terrain,tex).rgb;
        vec3 N=normalize(n);
        float facing=max(0.,dot(normalize(eye),N));
        float light=dot(N,normalize(vec3(-.8,.5,night?-1.5:.26)));
        float edge=pow(1.-facing,3.);
        float bright=smoothstep(-.12,.32,light)*(night?.38:1.);
        col=mix(col*vec3(.055,.12,.26),col*vec3(.74,.87,1.09),bright);
        col+=vec3(.12,.44,.99)*edge*(.4+bright);
        col+=vec3(.54,.71,1.)*pow(1.-facing,12.)*(.3+bright);
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  )
  earth.position.set(350, -714, -780)
  earth.rotation.set(-0.75, 2.5, -0.48)
  scene.add(earth)
  const atmosphere = new T.Mesh(
    new T.SphereGeometry(705, 120, 60),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.BackSide,
      vertexShader: `
      varying vec3 n,eye;
      void main(){
        n=normalMatrix*normal;
        vec4 v=modelViewMatrix*vec4(position,1.);
        eye=-v.xyz;
        gl_Position=projectionMatrix*v;
      }`,
      fragmentShader: `
      varying vec3 n,eye;
      void main(){
        float a=abs(dot(normalize(n),normalize(eye)));
        gl_FragColor=vec4(.12,.44,1.,.7*pow(clamp(a/.205,0.,1.),4.));
      }`,
    }),
  )
  atmosphere.position.copy(earth.position)
  scene.add(atmosphere)
  return { earth, map }
}

export function instrument(paint: Paint, canvas: HTMLCanvasElement, port: Port, night: boolean) {
  const context = canvas.getContext('webgl2', { antialias: true })
  if (!context) return schematic(paint, canvas, port)
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true })
  const adapt = renderScale(renderer)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.1, 4000)
  scene.background = new T.Color(0x020713)
  const { earth, map } = vista(scene, night)
  const { group, root, lights } = meridian(paint, port)
  const key = new T.DirectionalLight(night ? 0x7f96e4 : 0xffdbb0, night ? 1.2 : 3.4)
  key.position.set(-8, 5, 3.4)
  const rim = new T.DirectionalLight(0x78cfff, 2.3)
  rim.position.set(4, -4, -2)
  const lamp = new T.PointLight(0xc8eaff, night ? 155 : 46, 45)
  scene.add(group, key, rim, lamp, new T.HemisphereLight(0xc4e2ff, 0x729bef, night ? 0.41 : 0.92))
  const projection = new T.Vector3()
  let width = 0,
    height = 0
  function draw(f: Approach, a: Alignment, impact: number) {
    adapt(f.t > 0 && !impact, f.t * 1000)
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
      width = canvas.clientWidth
      height = canvas.clientHeight
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.fov = Math.max(54, (2 * Math.atan(0.32 / camera.aspect) * 180) / Math.PI)
      camera.updateProjectionMatrix()
    }
    if (terra?.complete && !map.version) map.needsUpdate = true
    earth.rotation.y = 2.5 + f.t * 0.003
    root.position.set(a.px, a.py, 0)
    root.rotation.z = f.t * port.rate
    lights.color.setHex(a.centered && a.safe ? 0x64ffc8 : 0xffb64d)
    camera.position.set(
      f.x + impact * Math.sin(impact * 37),
      f.y + impact * Math.sin(impact * 74),
      4.8 + f.range + impact,
    )
    camera.rotation.z = -0.009 * f.vx
    lamp.position.copy(camera.position)
    renderer.render(scene, camera)
    projection.copy(root.position).project(camera)
    return {
      x: (projection.x * width) / 2,
      y: (-projection.y * height) / 2,
      scale: ((height / 2) * camera.projectionMatrix.elements[5]) / camera.position.z,
    }
  }
  function dispose() {
    disposeMissionScene(scene)
    map.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { draw, dispose }
}

// Preserve the angular size and parallax of the guidance camera on a 2D canvas.
function schematic(paint: Paint, canvas: HTMLCanvasElement, port: Port) {
  const ctx = required(canvas.getContext('2d'))
  const seed = random(24)
  const stars = Array.from({ length: 780 }, () => [seed(), seed(), seed() ** 3 * 1.6])
  function draw(f: Approach, a: Alignment) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w
      canvas.height = h
    }
    const focal = Math.min(h * 0.981, w / 0.64)
    const scale = focal / (f.range + 4.8)
    const x = scale * a.dx,
      y = -scale * a.dy
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#030a16'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c4dcff'
    for (const [u, v, s] of stars) ctx.fillRect(u * w, v * h, s, s)
    function disc(x: number, y: number, r: number, color: string | CanvasGradient) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, r, 0, tau)
      ctx.fill()
    }
    ctx.save()
    const gradient = ctx.createRadialGradient(0.87 * w, 1.48 * h, 0.44 * h, 0.87 * w, 1.48 * h, h)
    gradient.addColorStop(0, '#021434')
    gradient.addColorStop(0.86, '#17438c')
    gradient.addColorStop(0.98, '#409eee')
    gradient.addColorStop(1, '#b9f4ff')
    disc(0.87 * w, 1.48 * h, h, gradient)
    ctx.restore()
    ctx.translate(w / 2, h / 2)
    ctx.save()
    const rear = focal / (f.range + 15)
    ctx.scale(rear, rear)
    ctx.translate(-f.x - port.arm, f.y)
    ctx.rotate(-port.roll)
    ctx.fillStyle = '#8197ad'
    ctx.fillRect(-32, -0.62, 64, 1.24)
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#cfdce0'
      ctx.fillRect(8 * side - 0.62, -7, 1.24, 14)
      for (const dir of [-1, 1]) {
        disc(8 * side, dir * 5, 2, '#bccada')
        disc(8 * side, dir * 5, 1.6, '#2e4563')
        disc(8 * side, dir * 5, 0.72, '#ffbe6c')
        for (let i = 0; i < 7; i++)
          for (let j = 0; j < 15; j++) {
            ctx.fillStyle = '#c3924f'
            ctx.fillRect(side * (13 + i * 3), dir * (1 + j * 1.3), side * 3, dir * 1.3)
            ctx.fillStyle = (i + j) % 2 ? '#193871' : '#224989'
            ctx.fillRect(side * (13 + i * 3), dir * (1 + j * 1.3), side * 2.94, dir * 1.24)
          }
      }
    }
    disc(0, 0, 4, '#a3b6c9')
    disc(0, 0, 3.5, '#25354f')
    ctx.restore()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ctx.rotate(-f.port.rate * f.t)
    disc(0, 0, 2, '#455b73')
    disc(0, 0, 1.69, '#91a2ae')
    disc(0, 0, 1.46, '#1b3149')
    disc(0, 0, 1.1, '#bdcddd')
    disc(0, 0, 1, '#192739')
    ctx.fillStyle = '#f4f7fa'
    ctx.textAlign = 'center'
    ctx.font = 'bold .58px sans-serif'
    ctx.fillText(port.name.slice(0, 2), 0, -0.14)
    for (let i = 0; i < 16; i++) {
      ctx.rotate(tau / 16)
      ctx.fillStyle = i % 2 ? '#131c2c' : paint.primary
      ctx.fillRect(1.3, -0.1, 0.45, 0.2)
      disc(1.94, 0, 0.092, a.centered && a.safe ? '#86ffd4' : '#ffa537')
    }
    return { x, y, scale }
  }
  return { draw, dispose() {} }
}

import { isMesh } from './resources.ts'
import { required } from '../required.ts'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { legs, type Ground, type Pose } from './eva-motion.ts'
import { crewMember } from '../crew.ts'

type Model = ReturnType<typeof model>
type Paint = T.ColorRepresentation | T.Material
type Motion = (p: Pose & { feet?: ReturnType<typeof legs>['feet'] }) => void
const ink = '#142037',
  graphite = '#374969',
  pearl = '#f3f7ff',
  alloy = '#94abc4'
const sides = [-1, 1]
const { sin, cos, PI } = Math

// Each rig owns its resources so the viewport can discard it on a crew change.
function model() {
  const paints = new Map<Paint, T.Material>()
  const sphere = new T.SphereGeometry(1, 32, 24)
  const joint = new T.SphereGeometry(1, 22, 16)
  const detail = new T.SphereGeometry(1, 14, 10)
  function add<O extends T.Object3D>(parent: T.Object3D, obj: O, x: number, y: number, z: number) {
    obj.position.set(x, y, z)
    parent.add(obj)
    return obj
  }
  const group = (parent: T.Object3D, x = 0, y = 0, z = 0) => add(parent, new T.Group(), x, y, z)
  function part(
    parent: T.Object3D,
    geometry: T.BufferGeometry,
    color: Paint,
    x: number,
    y: number,
    z: number,
  ) {
    if (!paints.has(color))
      paints.set(
        color,
        color instanceof T.Material
          ? color
          : new T.MeshPhongMaterial({ color, shininess: 26, specular: 0x232837 }),
      )
    const mesh = new T.Mesh(geometry, paints.get(color))
    mesh.castShadow = mesh.receiveShadow = !mesh.material.transparent
    return add(parent, mesh, x, y, z)
  }
  function oval(
    parent: T.Object3D,
    color: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const size = Math.max(w, h, d)
    const mesh = part(parent, size < 0.11 ? detail : size < 0.24 ? joint : sphere, color, x, y, z)
    mesh.scale.set(w, h, d)
    return mesh
  }
  const box = (
    parent: T.Object3D,
    color: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.025,
  ) => part(parent, new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z)
  const band = (parent: T.Object3D, color: Paint, y: number, r: number, h: number, bottom = r) =>
    part(parent, new T.CylinderGeometry(r, bottom, h, 40), color, 0, y, 0)
  function arc(parent: T.Object3D, color: Paint, r: number, ...points: number[][]) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    return part(parent, new T.TubeGeometry(path, 20, r, 8), color, 0, 0, 0)
  }
  const light = (color: T.ColorRepresentation) => new T.MeshBasicMaterial({ color })
  // Each joint moves independently. Bake only the solid paint on that
  // joint, keeping the visor, lights, eyes and jet effects separate.
  function finish(root: T.Object3D) {
    const paint = new T.MeshPhongMaterial({ vertexColors: true, shininess: 26, specular: 0x232837 })
    function isGroup(node: T.Object3D): node is T.Group {
      return node instanceof T.Group
    }
    const groups: T.Group[] = []
    root.traverse((node) => {
      if (isGroup(node)) groups.push(node)
    })
    for (const parent of groups) {
      const pieces = parent.children.filter(
        (mesh): mesh is T.Mesh<T.BufferGeometry, T.MeshPhongMaterial> =>
          isMesh(mesh) && mesh.material instanceof T.MeshPhongMaterial && !mesh.material.emissive.getHex(),
      )
      if (pieces.length < 2) continue
      const shapes = pieces.map((mesh) => {
        mesh.updateMatrix()
        const geo = mesh.geometry.clone().applyMatrix4(mesh.matrix)
        const n = geo.attributes.position.count
        if (!geo.index) geo.setIndex(Array.from({ length: n }, (_, i) => i))
        const rgb = new Float32Array(n * 3)
        for (let i = 0; i < rgb.length; i += 3) mesh.material.color.toArray(rgb, i)
        geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
        mesh.removeFromParent()
        return geo
      })
      part(parent, mergeGeometries(shapes), paint, 0, 0, 0)
    }
  }
  return { part, group, oval, box, band, arc, light, finish }
}

// Anchor the reflected horizon and the sun to the world as the camera orbits.
// A second scene render for the curved visor would be expensive on laptops.
function lens(clear: boolean) {
  const uniforms = {
    clearShell: { value: clear },
    sun: { value: new T.Vector3(-0.6, 0.7, 0.3).normalize() },
    daylight: { value: 1 },
    atmosphere: { value: 1 },
  }
  const material = new T.ShaderMaterial({
    transparent: clear,
    depthWrite: !clear,
    uniforms,
    vertexShader: `
      varying vec3 n, eye;
      void main(){
        vec4 p = modelViewMatrix * vec4(position,1.);
        n = normalMatrix * normal;
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 n, eye;
      uniform bool clearShell;
      uniform vec3 sun;
      uniform float daylight, atmosphere;
      void main(){
        vec3 N = normalize(n), V = normalize(eye);
        vec3 R = transpose(mat3(viewMatrix)) * reflect(-V,N);
        float edge = pow(1.-clamp(dot(N,V),0.,1.), 3.);
        float y = R.y + .055 + .045*sin(R.x*9.+R.z*4.) + .013*sin(41.*R.x+R.z*16.);
        vec3 sky = mix(vec3(1.,.60,.12),vec3(.38,.088,.012),smoothstep(.05,1.,y));
        vec3 ground = mix(vec3(.022,.009,.016),vec3(.86,.25,.02),smoothstep(0.,1.,-y));
        sky = mix(vec3(.012,.017,.046),sky,atmosphere*daylight);
        ground *= .23 + .77*daylight;
        vec3 c = mix(ground,sky,smoothstep(-.02,.03,y)) + edge * vec3(.9,.78,.55);
        float facing = max(0.,dot(R,sun));
        float shine = daylight*(.45*pow(facing,22.) + 2.2*smoothstep(.985,.999,facing));
        shine += .42*smoothstep(.987,.999,dot(R,normalize(vec3(.74,.51,-.4))));
        if(clearShell) c = vec3(.38,.87,1.);
        gl_FragColor = vec4(c + shine,clearShell ? .06 + edge*.85 + shine*.75 : 1.);
        #include <colorspace_fragment>
      }`,
  })
  return { material, uniforms }
}

function helmet(m: Model, head: T.Group, accent: string) {
  const { oval, box, group, band, light } = m
  oval(head, pearl, 0, 0.01, -0.032, 0.359, 0.354, 0.332)
  oval(head, graphite, 0, 0, 0.055, 0.361, 0.314, 0.283)
  oval(head, ink, 0, 0, 0.092, 0.358, 0.3, 0.28)
  const visor = lens(false)
  oval(head, visor.material, 0, 0, 0.147, 0.337, 0.267, 0.271)
  // A painted centre stripe follows the crown and wraps around the back.
  for (const [width, color, offset] of [
    [0.112, graphite, 0.003],
    [0.071, accent, 0.005],
  ] as const) {
    const stripe = new T.SphereGeometry(1, 40, 4, 0, 2 * PI, PI / 2 - width, 2 * width)
    stripe.rotateZ(PI / 2)
    stripe.scale(0.359 + offset, 0.354 + offset, 0.332 + offset)
    m.part(head, stripe, color, 0, 0.01, -0.032)
  }
  for (const s of sides) {
    const hub = group(head, s * 0.346, -0.018, -0.031)
    hub.rotation.z = (-s * PI) / 2
    band(hub, ink, 0, 0.134, 0.07)
    band(hub, pearl, 0.04, 0.113, 0.056)
    band(hub, accent, 0.071, 0.085, 0.012)
    band(hub, graphite, 0.08, 0.058, 0.011)
    box(head, graphite, s * 0.221, 0.233, 0.178, 0.12, 0.076, 0.094).rotation.y = s * 0.55
    box(head, light('#fff8cf'), s * 0.24, 0.234, 0.217, 0.081, 0.033, 0.03).rotation.y = s * 0.55
  }
  box(head, graphite, 0, -0.035, -0.35, 0.26, 0.101, 0.04)
  for (const x of [-0.075, 0, 0.075]) box(head, accent, x, -0.035, -0.374, 0.044, 0.033, 0.012)
  return visor.uniforms
}

function alien(
  m: Model,
  head: T.Group,
  body: T.Group,
  { id, skin = pearl, accent }: ReturnType<typeof crewMember>,
  motion: Motion[],
) {
  const { group, oval, arc, band, light, part } = m
  const white = light('#ffffff'),
    pupil = new T.MeshPhongMaterial({
      color: '#0a1028',
      emissive: '#0c0e1d',
      specular: 0x576581,
      shininess: 50,
    }),
    glow = light(accent)
  const eyes: T.Group[] = []
  function eye(x: number, y: number, z: number, r: number, iris: string) {
    const socket = group(head, x, y, z)
    socket.rotation.y = x * 1.7
    oval(socket, ink, 0, 0, 0, r, r * 1.1, r * 0.56)
    oval(socket, light(iris), 0, -r * 0.05, r * 0.14, r * 0.91, r * 0.98, r * 0.53)
    oval(socket, pupil, 0, r * 0.015, r * 0.39, r * 0.68, r * 0.81, r * 0.42)
    oval(socket, white, -r * 0.24, r * 0.36, r * 0.75, r * 0.207, r * 0.207, r * 0.09)
    oval(socket, white, r * 0.33, r * 0.18, r * 0.78, r * 0.085, r * 0.085, r * 0.046)
    eyes.push(socket)
  }
  motion.push(({ blink }) => {
    for (const eye of eyes) eye.scale.y = 0.05 + 0.95 * blink
  })
  if (id === 'nacre') {
    // External gills fold inside a water-filled pressure globe.
    oval(head, skin, 0, -0.236, 0, 0.126, 0.113, 0.126)
    oval(head, skin, 0, 0, 0, 0.295, 0.259, 0.268)
    oval(head, '#baffea', 0, -0.089, 0.116, 0.248, 0.155, 0.157)
    for (const s of sides) {
      eye(s * 0.127, 0.019, 0.224, 0.078, '#077684')
      oval(head, '#ff8c9a', s * 0.185, -0.062, 0.201, 0.042, 0.019, 0.015).rotation.y = s * 0.72
      const gills = group(head, s * 0.236, 0.015, 0)
      for (let i = -1; i <= 1; i++) {
        const fin = group(gills, 0, i * 0.049, 0)
        fin.rotation.z = -s * (1.37 - i * 0.72)
        oval(fin, '#eb526d', 0, 0.066, 0, 0.043, 0.102, 0.052)
        oval(fin, '#ffafa2', 0, 0.094, 0.042, 0.014, 0.052, 0.012)
      }
      motion.push(({ t, drive, tuck, turn }) => {
        gills.rotation.x = 0.21 * sin(t * 3 + s * 0.5) + 0.14 * drive - 0.27 * tuck
        gills.rotation.y = 0.18 * turn + s * 0.1 * cos(t * 3.1)
      })
    }
    for (const x of [-0.052, 0, 0.052])
      oval(head, white, x, 0.15 - Math.abs(x) * 0.46, 0.217, 0.013, 0.015, 0.015)
    arc(head, ink, 0.008, [-0.048, -0.071, 0.271], [0, -0.092, 0.273], [0.048, -0.071, 0.271])
    oval(head, lens(true).material, 0, 0, 0, 0.44, 0.426, 0.433)
    band(head, ink, -0.298, 0.323, 0.055, 0.286)
    band(head, accent, -0.284, 0.333, 0.018)
  } else if (id === 'vesper') {
    oval(head, skin, 0, -0.252, 0, 0.134, 0.147, 0.134)
    oval(head, skin, 0, 0.005, 0, 0.336, 0.294, 0.286)
    for (const s of sides) {
      const ear = group(head, s * 0.229, 0.17, -0.033)
      ear.rotation.z = -s * 0.47
      part(ear, new T.ConeGeometry(0.163, 0.39, 32), skin, 0, 0.124, 0).scale.z = 0.61
      part(ear, new T.ConeGeometry(0.106, 0.273, 32), '#593776', 0, 0.135, 0.033).scale.z = 0.63
      motion.push(({ t, turn, speed, tuck, impact }) => {
        ear.rotation.z =
          -s * (0.47 + 0.19 * Math.max(0, sin(t * 2.3 + s)) ** 12 + impact * 0.31) + turn * 0.17
        ear.rotation.x = -0.37 * speed - 0.19 * tuck + 0.13 * sin(t * 3 + s)
      })
      oval(head, '#eadbff', s * 0.091, -0.112, 0.182, 0.163, 0.113, 0.09)
      eye(s * 0.143, 0.017, 0.244, 0.096, '#ffbf45')
      for (let i = 0; i < 2; i++)
        oval(
          head,
          '#603899',
          s * (0.26 - i * 0.014),
          -0.054 - i * 0.047,
          0.163,
          0.055,
          0.012,
          0.021,
        ).rotation.y = s * 0.85
      arc(head, ink, 0.006, [0, -0.111, 0.276], [s * 0.032, -0.131, 0.277], [s * 0.06, -0.12, 0.274])
      oval(head, '#61359a', s * 0.064, 0.209, 0.186, 0.025, 0.066, 0.02).rotation.z = -s * 0.33
    }
    oval(head, ink, 0, -0.092, 0.268, 0.037, 0.022, 0.021)
    const tail = group(body, 0, 0.684, -0.127)
    const path = [
      [0, 0, 0],
      [0.26, -0.24, -0.36],
      [0.62, -0.19, -0.54],
      [0.72, 0.14, -0.53],
      [0.66, 0.32, -0.43],
    ]
    arc(tail, skin, 0.073, ...path)
    oval(tail, '#eadbff', 0.677, 0.276, -0.458, 0.092, 0.147, 0.092).rotation.z = 0.35
    motion.push(({ t, turn, drive, speed, tuck, impact }) => {
      tail.rotation.y = 0.28 + 0.36 * sin(2 * t) + 0.54 * speed - 0.3 * turn
      tail.rotation.x = 0.13 * cos(t * 2.1) + 0.22 * drive + 0.29 * tuck - 0.19 * impact
      tail.rotation.z = 0.14 * sin(t * 2.6) + 0.12 * drive
    })
  } else if (id === 'helion') {
    // A single eye surrounded by a double fan of solar spines.
    for (let i = 0; i < 13; i++) {
      const ray = group(head)
      ray.rotation.z = ((i - 6) * PI) / 10
      motion.push(({ t, impact, air, speed }) => {
        ray.rotation.x = 0.09 * sin(t * 3.2 - i * 0.62) - 0.24 * speed - 0.17 * air
        ray.scale.y = 1 + 0.034 * sin(t * 3.2 - i * 0.62) - 0.09 * impact
      })
      oval(ray, i % 2 ? '#ee4933' : '#ffab28', 0, 0.329, -0.092, 0.085, i % 2 ? 0.119 : 0.18, 0.084)
      oval(ray, '#ffdb64', 0, 0.327, -0.018, 0.033, 0.081, 0.021)
    }
    oval(head, skin, 0, 0.004, 0, 0.348, 0.343, 0.29)
    oval(head, '#ffcd58', 0, -0.015, 0.109, 0.295, 0.284, 0.217)
    eye(0, 0.015, 0.279, 0.196, '#18e3d7')
    arc(head, ink, 0.011, [-0.067, -0.207, 0.256], [0, -0.222, 0.248], [0.067, -0.207, 0.256])
    for (const s of sides)
      for (let i = 0; i < 3; i++)
        oval(head, '#ce3926', s * (0.218 + i * 0.023), -0.124 + 0.033 * i, 0.226, 0.014, 0.014, 0.016)
  } else {
    oval(head, skin, 0, -0.268, 0, 0.124, 0.116, 0.124)
    oval(head, skin, 0, -0.02, 0, 0.289, 0.273, 0.258)
    for (const s of sides) eye(s * 0.117, -0.052, 0.226, 0.068, '#6bffff')
    for (const s of sides)
      for (let i = 0; i < 3; i++)
        oval(head, glow, s * (0.145 + i * 0.024), -0.13 + i * 0.013, 0.177 - i * 0.014, 0.01, 0.01, 0.011)
    const bell = group(head, 0, 0.096, 0)
    const cap = part(bell, new T.SphereGeometry(1, 48, 24, 0, PI * 2, 0, PI / 2), '#536bf5', 0, 0, 0)
    cap.scale.set(0.461, 0.317, 0.442)
    oval(bell, glow, 0, 0.002, 0, 0.46, 0.045, 0.441)
    for (let i = 0; i < 14; i++) {
      const a = (i * PI) / 7,
        y = i % 2 ? 0.219 : 0.123
      const r = Math.sqrt(1 - (y / 0.317) ** 2)
      oval(bell, glow, 0.457 * r * sin(a), y, 0.44 * r * cos(a), 0.035, 0.036, 0.035)
    }
    motion.push(({ t, impact, tuck }) => {
      const pulse = 0.075 * sin(3 * t) - 0.19 * impact + 0.08 * tuck
      bell.scale.set(1 - 0.42 * pulse, 1 + pulse, 1 - 0.42 * pulse)
    })
    for (let i = 0; i < 7; i++) {
      const a = (i * 2 * PI) / 7
      const strand = group(body, 0.19 * sin(a), 0.761, 0.153 * cos(a))
      arc(
        strand,
        i % 2 ? skin : '#36c4ec',
        0.034,
        [0, 0, 0],
        [0.062 * sin(a), -0.24, 0.06 * cos(a)],
        [0.132 * sin(a), -0.42, -0.05],
        [0.094 * sin(a), -0.53, -0.17],
      )
      oval(strand, glow, 0.094 * sin(a), -0.53, -0.17, 0.042, 0.071, 0.041)
      motion.push(({ t, speed, tuck, turn, impact }) => {
        strand.rotation.x = 0.22 * sin(3.8 * t + a) + speed * 0.53 + tuck * 0.48 + 0.18 * impact * cos(a)
        strand.rotation.z = 0.15 * cos(3.2 * t + a) + 0.35 * turn + (0.15 * tuck + 0.31 * impact) * sin(a)
      })
    }
  }
}

// Gimballed cold-gas outlets. The plume points opposite the actual burn,
// including while braking, and tapers away as the valve closes.
function thruster(m: Model, back: T.Group, s: number, accent: string, motion: Motion[]) {
  const pod = m.group(back, s * 0.333, -0.025, -0.085)
  m.box(pod, graphite, 0, 0, 0, 0.146, 0.241, 0.177, 0.038)
  m.box(pod, accent, 0, 0.045, 0, 0.154, 0.045, 0.183, 0.01)
  const swivel = m.group(pod, 0, -0.079, 0)
  m.band(swivel, alloy, -0.055, 0.046, 0.1, 0.078)
  m.band(swivel, ink, -0.106, 0.065, 0.014)
  const vapor = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying float strength;
      void main(){
        strength=uv.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying float strength;
      void main(){gl_FragColor=vec4(.07+.62*strength,.72,1.,.94*strength);}`,
  })
  const plume = m.part(
    swivel,
    new T.CylinderGeometry(0.059, 0.154, 1, 14, 1, true).translate(0, -0.5, 0),
    vapor,
    0,
    -0.114,
    0,
  )
  // The regolith is a transparent mesh with fading edges.
  plume.renderOrder = 2
  const core = m.oval(swivel, m.light('#c2faff'), 0, -0.116, 0, 0.055, 0.034, 0.055)
  const down = new T.Vector3(0, -1, 0),
    exhaust = new T.Vector3()
  motion.push(({ t, side, forward, jetY }) => {
    // Only the outboard port fires for a sideways command.
    exhaust.set(s * (Math.max(0, -s * side) + 0.26 * Math.abs(jetY)), -jetY, -forward)
    const power = exhaust.length()
    core.visible = plume.visible = power > 0.018
    if (!plume.visible) {
      swivel.quaternion.identity()
      return
    }
    swivel.quaternion.setFromUnitVectors(down, exhaust.normalize())
    plume.scale.y = (1.02 + 0.085 * sin(47 * t + s)) * Math.min(1, power)
  })
}

function torso(
  m: Model,
  body: T.Group,
  { suit, accent, helmet, id }: ReturnType<typeof crewMember>,
  motion: Motion[],
) {
  const { oval, box, band, arc, light } = m
  const screen = light('#85ffff')
  oval(body, ink, 0, 0.769, 0, 0.243, 0.156, 0.18)
  oval(body, suit, 0, 1.015, 0, 0.282, 0.333, 0.21)
  band(body, ink, 1.263, 0.259, 0.076)
  band(body, accent, 1.288, 0.268, 0.027)
  band(body, graphite, 0.818, 0.254, 0.085).scale.z = 0.81
  box(body, alloy, 0, 0.819, 0.206, 0.141, 0.086, 0.034)
  box(body, ink, 0, 0.819, 0.228, 0.091, 0.041, 0.018)
  // Raised flight computer, backlit readout and recessed keys.
  box(body, graphite, 0, 1.069, 0.195, 0.326, 0.214, 0.083, 0.044)
  box(body, ink, 0, 1.079, 0.239, 0.281, 0.142, 0.025)
  for (let i = 0; i < 5; i++)
    box(body, screen, -0.1 + i * 0.03, 1.082 + i * 0.004, 0.255, 0.022, 0.029 + i * 0.009, 0.009)
  for (const s of sides) {
    const strap = box(body, helmet ? graphite : accent, s * 0.174, 1.163, 0.143, 0.055, 0.155, 0.056)
    strap.rotation.z = -s * 0.34
    strap.rotation.x = -0.55
  }
  for (const x of [-0.081, 0, 0.081]) box(body, accent, x, 1.013, 0.255, 0.052, 0.025, 0.012)
  for (const y of [1.076, 1.113]) oval(body, screen, 0.092, y, 0.256, 0.012, 0.012, 0.007)
  const back = m.group(body, 0, 1.023, -0.238)
  box(back, ink, 0, 0, 0, 0.435, 0.549, 0.23, 0.062)
  box(back, suit, 0, 0, -0.089, 0.366, 0.481, 0.132, 0.044)
  box(back, accent, 0, 0.103, -0.155, 0.353, 0.103, 0.021)
  for (let i = 0; i < 4; i++) box(back, graphite, 0, -0.042 - 0.041 * i, -0.157, 0.222, 0.022, 0.018)
  box(back, screen, 0, 0.102, -0.171, 0.167, 0.023, 0.011)
  if (!helmet) back.scale.set(0.81, 0.81, 0.78)
  if (id === 'terran') {
    box(back, graphite, -0.172, 0.322, 0, 0.023, 0.435, 0.023)
    oval(back, light('#ff562e'), -0.172, 0.54, 0, 0.026, 0.038, 0.026)
  }
  for (const s of sides) {
    thruster(m, back, s, accent, motion)
    oval(back, alloy, s * 0.208, 0.003, -0.033, 0.068, 0.221, 0.079)
    box(back, graphite, s * 0.212, 0.026, -0.038, 0.14, 0.047, 0.158)
    box(body, suit, s * 0.213, 0.783, 0.091, 0.091, 0.124, 0.124)
    if (helmet) {
      arc(
        body,
        graphite,
        0.029,
        [s * 0.16, 0.942, 0.165],
        [s * 0.241, 0.877, 0.185],
        [s * 0.307, 0.811, -0.104],
        [s * 0.21, 0.868, -0.299],
      )
      oval(body, accent, s * 0.16, 0.946, 0.168, 0.046, 0.048, 0.047)
    }
  }
}

function arm(
  m: Model,
  body: T.Group,
  { suit, accent, id }: ReturnType<typeof crewMember>,
  s: number,
  lower: boolean,
  motion: Motion[],
) {
  const upper = id === 'helion' && !lower
  const { group, oval, band, box } = m
  const shoulder = group(body, s * (lower ? 0.264 : 0.316), lower ? 0.903 : 1.164, lower ? 0.054 : 0)
  const elbow = group(shoulder, 0, -0.269, 0)
  oval(shoulder, graphite, 0, -0.108, 0, 0.105, 0.179, 0.107)
  oval(shoulder, upper ? accent : suit, 0, -0.014, 0, 0.133, 0.143, 0.145)
  band(shoulder, accent, -0.085, 0.129, 0.058, 0.119)
  band(shoulder, suit, -0.16, 0.108, 0.082, 0.102)
  oval(shoulder, ink, 0, -0.264, 0, 0.098, 0.092, 0.096)
  oval(elbow, suit, 0, -0.133, 0, 0.107, 0.152, 0.117)
  band(elbow, accent, -0.206, 0.104, 0.045)
  band(elbow, graphite, -0.244, 0.099, 0.038)
  const wrist = group(elbow, 0, -0.264, 0)
  oval(wrist, ink, 0, -0.054, 0, 0.084, 0.103, 0.093)
  box(wrist, suit, s * 0.054, -0.038, 0, 0.072, 0.094, 0.139)
  oval(wrist, graphite, -s * 0.05, -0.041, 0.073, 0.041, 0.069, 0.049)
  for (let i = -1; i <= 1; i++) oval(wrist, graphite, 0, -0.11, 0.048 * i, 0.062, 0.055, 0.027)
  if (lower) shoulder.scale.setScalar(0.74)
  motion.push(({ t, cycle, stride, turn, air, ascent, impact, breath, reach }) => {
    const swing = stride * cos(cycle + (lower ? 0.22 : 0.63)) * s
    const extend = s === 1 && !upper ? reach : 0
    const spread = upper ? 1.06 : lower ? 0.32 : 0.19
    shoulder.rotation.z =
      s *
        (spread +
          0.046 * breath +
          0.07 * stride +
          air * ((upper ? 0.48 : lower ? 0.29 : 0.92) + 0.11 * sin(t * 2.6 + s)) +
          0.18 * impact +
          0.21 * (reach - extend)) -
      0.18 * turn
    shoulder.rotation.x =
      (lower ? -0.06 : 0.1) +
      swing * (lower ? -0.37 : 0.72) +
      0.22 * stride -
      air * (0.22 + 0.31 * ascent + 0.12 * s * sin(t * 3)) -
      0.4 * impact -
      0.93 * extend
    elbow.rotation.x =
      (lower ? -0.68 : upper ? -0.91 : -0.45) -
      0.54 * stride +
      0.23 * swing +
      0.068 * cos(t * 2 + s) -
      0.23 * air +
      0.35 * extend
    wrist.rotation.x = 0.09 * sin(t * 2.5 + s) + 0.14 * swing - 0.19 * air
    wrist.rotation.z = s * (0.1 * breath + 0.21 * air - 0.14 * extend)
  })
}

function leg(
  m: Model,
  body: T.Group,
  { suit, accent }: ReturnType<typeof crewMember>,
  s: number,
  motion: Motion[],
) {
  const { group, oval, box, band } = m
  const hip = group(body, s * 0.136, 0.732, 0)
  const knee = group(hip, 0, -0.31, 0)
  const ankle = group(knee, 0, -0.299, 0)
  oval(hip, suit, 0, -0.138, 0, 0.131, 0.208, 0.141)
  band(hip, accent, -0.19, 0.134, 0.054, 0.131).scale.z = 1.085
  box(hip, suit, s * 0.105, -0.116, 0, 0.081, 0.135, 0.157)
  oval(knee, ink, 0, -0.008, 0, 0.121, 0.128, 0.128)
  box(knee, graphite, 0, -0.006, 0.107, 0.164, 0.158, 0.081, 0.039)
  box(knee, alloy, 0, 0.02, 0.15, 0.092, 0.018, 0.009)
  oval(knee, suit, 0, -0.171, 0, 0.119, 0.158, 0.128)
  band(knee, graphite, -0.251, 0.122, 0.064)
  band(knee, accent, -0.222, 0.123, 0.024)
  box(ankle, ink, 0, -0.025, 0.044, 0.245, 0.151, 0.36, 0.064)
  box(ankle, graphite, 0, -0.094, 0.044, 0.25, 0.058, 0.372)
  box(ankle, suit, 0, 0.001, 0.116, 0.232, 0.124, 0.223, 0.042)
  motion.push(({ feet }) => {
    const foot = required(feet)[s === 1 ? 1 : 0]
    hip.rotation.x = foot.hip
    knee.rotation.x = foot.knee
    ankle.rotation.x = foot.ankle
  })
}

// Ambient contact under the boots remains visible when the sun casts the
// directional shadow out of frame. Vertex alpha keeps the edges soft.
function contactShadow(root: T.Object3D) {
  const geometry = new T.PlaneGeometry(2, 2, 16, 16).rotateX(-PI / 2)
  const points = geometry.attributes.position
  const colors = []
  for (let i = 0; i < points.count; i++) {
    const radius = points.getX(i) ** 2 + points.getZ(i) ** 2
    colors.push(0.01, 0.015, 0.026, Math.max(0, 1 - radius) ** 3)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  const shadow = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  shadow.renderOrder = 1
  root.add(shadow)
  return ({ x, z, heading, rise }: Pose, ground: Ground) => {
    const dx = ground(x + 0.5, z) - ground(x - 0.5, z)
    const dz = ground(x, z + 0.5) - ground(x, z - 0.5)
    shadow.rotation.set(-dz * cos(heading) - dx * sin(heading), 0, dx * cos(heading) - dz * sin(heading))
    shadow.position.y = 0.022
    shadow.material.opacity = 0.52 / (1 + rise * 1.9)
    const spread = Math.min(0.5, rise * 0.28)
    shadow.scale.set(0.73 + spread, 1, 0.85 + spread)
  }
}

export function astronaut(id?: string) {
  const member = crewMember(id)
  const m = model(),
    root = new T.Group(),
    pelvis = m.group(root),
    waist = m.group(pelvis, 0, 0.732),
    body = m.group(waist, 0, -0.732),
    head = m.group(body, 0, 1.604, 0)
  const shadow = contactShadow(root)
  const motion: Motion[] = []
  const floating = member.id === 'luma'
  torso(m, body, member, motion)
  const visor = member.id === 'terran' ? helmet(m, head, member.accent) : null
  if (!visor) alien(m, head, body, member, motion)
  for (const s of sides) {
    arm(m, body, member, s, false, motion)
    if (member.id === 'helion') arm(m, body, member, s, true, motion)
    if (!floating) leg(m, pelvis, member, s, motion)
  }
  m.finish(root)
  function walk(p: Pose, ground: Ground) {
    const { heading, t, rise, turn, drive, lean, bank, look, breath, air, ascent, reach, impact } = p
    const stance = floating ? { bob: p.hover } : legs(p, ground)
    root.rotation.y = heading
    shadow(p, ground)
    pelvis.position.y = rise + stance.bob
    waist.rotation.set(lean, -0.135 * drive + 0.145 * turn - 0.25 * reach, bank, 'YXZ')
    waist.position.y = 0.732 + 0.008 * breath
    head.rotation.y = look - 0.73 * waist.rotation.y
    head.rotation.z = -bank * 0.65 + 0.027 * sin(1.49 * t)
    head.rotation.x = 0.031 * sin(t * 2.4) - lean * 0.71 - 0.17 * ascent * air + 0.37 * reach + 0.09 * impact
    const pose = { ...p, ...stance }
    for (const move of motion) move(pose)
  }
  function illuminate(direction: T.Vector3Like, daylight: number, atmosphere: boolean | number) {
    if (!visor) return
    visor.sun.value.copy(direction).normalize()
    visor.daylight.value = daylight
    visor.atmosphere.value = atmosphere ? 1 : 0
  }
  return { id: member.id, root, walk, illuminate }
}

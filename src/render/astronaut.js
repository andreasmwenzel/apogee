import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { crewMember } from '../crew.js'

const ink = '#142037',
  graphite = '#374969',
  pearl = '#f3f7ff',
  alloy = '#94abc4'
const sides = [-1, 1]
const { sin, cos, PI } = Math

// Each rig owns its resources so the viewport can discard it on a crew change.
function model() {
  const paints = new Map()
  const sphere = new T.SphereGeometry(1, 32, 24)
  function add(parent, obj, x, y, z) {
    obj.position.set(x, y, z)
    parent.add(obj)
    return obj
  }
  const group = (parent, x = 0, y = 0, z = 0) => add(parent, new T.Group(), x, y, z)
  function part(parent, geometry, color, x, y, z) {
    if (!paints.has(color))
      paints.set(
        color,
        color.isMaterial ? color : new T.MeshPhongMaterial({ color, shininess: 26, specular: 0x232837 }),
      )
    const mesh = new T.Mesh(geometry, paints.get(color))
    mesh.castShadow = mesh.receiveShadow = !mesh.material.transparent
    return add(parent, mesh, x, y, z)
  }
  function oval(parent, color, x, y, z, w, h, d) {
    const mesh = part(parent, sphere, color, x, y, z)
    mesh.scale.set(w, h, d)
    return mesh
  }
  const box = (parent, color, x, y, z, w, h, d, r = 0.025) =>
    part(parent, new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z)
  const band = (parent, color, y, r, h, bottom = r) =>
    part(parent, new T.CylinderGeometry(r, bottom, h, 40), color, 0, y, 0)
  function arc(parent, color, r, ...points) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    return part(parent, new T.TubeGeometry(path, 20, r, 8), color, 0, 0, 0)
  }
  const light = (color) => new T.MeshBasicMaterial({ color })
  return { part, group, oval, box, band, arc, light }
}

// Reflect a stylised horizon in the gold faceplate. Both shells use the
// view-space surface normal so the highlights move as the player orbits.
function lens(clear) {
  return new T.ShaderMaterial({
    transparent: clear,
    depthWrite: !clear,
    uniforms: { clearShell: { value: clear } },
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
      void main(){
        vec3 N = normalize(n), V = normalize(eye);
        vec3 R = reflect(-V,N);
        float edge = pow(1.-clamp(dot(N,V),0.,1.), 3.);
        float y = R.y + .09 + .045*sin(R.x*9.) + .013*sin(41.*R.x);
        vec3 sky = mix(vec3(1.,.60,.12),vec3(.38,.088,.012),smoothstep(.05,1.,y));
        vec3 ground = mix(vec3(.022,.009,.016),vec3(.86,.25,.02),smoothstep(0.,1.,-y));
        vec3 c = mix(ground,sky,smoothstep(-.02,.03,y)) + edge * vec3(.9,.78,.55);
        float shine = smoothstep(.925,.982,dot(R,normalize(vec3(-.62,.76,.25))));
        shine += .7*smoothstep(.98,.998,dot(R,normalize(vec3(.74,.51,-.4))));
        if(clearShell) c = vec3(.38,.87,1.);
        gl_FragColor = vec4(c + shine,clearShell ? .06 + edge*.85 + shine*.75 : 1.);
        #include <colorspace_fragment>
      }`,
  })
}

function helmet(m, head, accent) {
  const { oval, box, group, band, light } = m
  oval(head, pearl, 0, 0.01, -0.032, 0.359, 0.354, 0.332)
  oval(head, graphite, 0, 0, 0.055, 0.361, 0.314, 0.283)
  oval(head, ink, 0, 0, 0.092, 0.358, 0.3, 0.28)
  oval(head, lens(false), 0, 0, 0.147, 0.337, 0.267, 0.271)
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
}

function alien(m, head, body, { id, skin, accent }, motion) {
  const { group, oval, arc, band, light, part } = m
  const white = light('#ffffff'),
    pupil = new T.MeshPhongMaterial({
      color: '#0a1028',
      emissive: '#0c0e1d',
      specular: 0x576581,
      shininess: 50,
    }),
    glow = light(accent)
  const eyes = []
  function eye(x, y, z, r, iris) {
    const socket = group(head, x, y, z)
    socket.rotation.y = x * 1.7
    oval(socket, ink, 0, 0, 0, r, r * 1.1, r * 0.56)
    oval(socket, light(iris), 0, -r * 0.05, r * 0.14, r * 0.91, r * 0.98, r * 0.53)
    oval(socket, pupil, 0, r * 0.015, r * 0.39, r * 0.68, r * 0.81, r * 0.42)
    oval(socket, white, -r * 0.24, r * 0.36, r * 0.75, r * 0.207, r * 0.207, r * 0.09)
    oval(socket, white, r * 0.33, r * 0.18, r * 0.78, r * 0.085, r * 0.085, r * 0.046)
    eyes.push(socket)
  }
  motion.push((t) => {
    const blink = Math.min(1, Math.abs(((t + 1.42) % 3.8) - 1.9) * 11)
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
      motion.push((t) => (gills.rotation.x = 0.22 * sin(t * 3)))
    }
    for (const x of [-0.052, 0, 0.052])
      oval(head, white, x, 0.15 - Math.abs(x) * 0.46, 0.217, 0.013, 0.015, 0.015)
    arc(head, ink, 0.008, [-0.048, -0.071, 0.271], [0, -0.092, 0.273], [0.048, -0.071, 0.271])
    oval(head, lens(true), 0, 0, 0, 0.44, 0.426, 0.433)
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
      motion.push((t) => (ear.rotation.z = -s * (0.47 + 0.15 * Math.pow(Math.max(0, sin(t * 3 + s)), 8))))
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
    motion.push((t) => (tail.rotation.y = 0.52 * sin(2 * t)))
  } else if (id === 'helion') {
    // A single eye surrounded by a double fan of solar spines.
    for (let i = 0; i < 13; i++) {
      const ray = group(head)
      ray.rotation.z = ((i - 6) * PI) / 10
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
    motion.push((t) => (bell.scale.y = 1 + 0.063 * sin(3 * t)))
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
      motion.push((t, stride) => (strand.rotation.x = 0.18 * sin(3.8 * t + i) + stride * 0.48))
    }
  }
}

function torso(m, body, { suit, accent, helmet, id }) {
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

function arm(m, body, { suit, accent, id }, s, lower, motion) {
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
  oval(elbow, ink, 0, -0.318, 0, 0.084, 0.103, 0.093)
  box(elbow, suit, s * 0.054, -0.302, 0, 0.072, 0.094, 0.139)
  oval(elbow, graphite, -s * 0.05, -0.305, 0.073, 0.041, 0.069, 0.049)
  for (let i = -1; i <= 1; i++) oval(elbow, graphite, 0, -0.374, 0.048 * i, 0.062, 0.055, 0.027)
  if (lower) shoulder.scale.setScalar(0.74)
  motion.push((t, stride, swing) => {
    shoulder.rotation.z =
      s * (upper ? 1.13 + 0.08 * sin(t * 2) : lower ? 0.32 : 0.19 + 0.042 * sin(t * 2)) + s * stride * 0.08
    shoulder.rotation.x = (lower ? -0.06 : 0.1) + s * swing * (lower ? -0.36 : 0.5)
    elbow.rotation.x = (lower ? -0.68 : upper ? -0.96 : -0.45) - 0.29 * stride + 0.049 * cos(t * 2 + s)
  })
}

function leg(m, body, { suit, accent }, s, motion) {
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
  motion.push((t, stride, swing, lift) => {
    const bend = 0.79 * stride * Math.max(0, s * lift)
    hip.rotation.x = -0.57 * s * swing - bend * 0.5
    knee.rotation.x = bend
    ankle.rotation.x = -hip.rotation.x - bend
  })
}

export function astronaut(id) {
  const member = crewMember(id)
  const m = model(),
    root = new T.Group(),
    body = m.group(root),
    head = m.group(body, 0, 1.604, 0)
  const motion = []
  const floating = member.id === 'luma'
  torso(m, body, member)
  if (member.id === 'terran') helmet(m, head, member.accent)
  else alien(m, head, body, member, motion)
  for (const s of sides) {
    arm(m, body, member, s, false, motion)
    if (member.id === 'helion') arm(m, body, member, s, true, motion)
    if (!floating) leg(m, body, member, s, motion)
  }
  let lastPace,
    stride = 0
  function walk({ pace, heading = 0 }, t, ease) {
    if (lastPace == null) root.rotation.y = heading
    const moving = lastPace != null && pace !== lastPace
    lastPace = pace
    stride += ((moving ? 1 : 0) - stride) * ease
    const turn = heading - root.rotation.y
    root.rotation.y += Math.atan2(sin(turn), cos(turn)) * ease
    const swing = stride * sin(pace)
    body.position.y = floating ? 0.07 + 0.073 * sin(t * 3) : -0.089 * swing * swing
    body.rotation.y = 0.092 * swing
    body.rotation.x = (floating ? 0.16 : 0.058) * stride
    head.rotation.y = 0.145 * sin(t * 1.7) * (1 - stride) - 0.06 * swing
    head.rotation.x = 0.035 * sin(t * 2.4) - body.rotation.x * 0.64
    head.position.y = 1.604 + 0.009 * sin(t * 2.9)
    for (const move of motion) move(t, stride, swing, cos(pace))
  }
  return { id: member.id, root, walk }
}

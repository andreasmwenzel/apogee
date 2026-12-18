import * as T from 'three'
import { drawBurst, impactBursts, type Burst } from '../../../src/render/impact-burst.ts'
import { required } from '../../../src/required.ts'
import { panel } from '../../../src/render/palette.ts'

const query = new URLSearchParams(location.search)
const air = Number(query.get('air') ?? 1)
const mode = query.get('mode') ?? 'scene'
const fixed = query.has('time') ? Number(query.get('time')) : null
const backdrop = air > 0.5 ? '#7fb0de' : '#05070c'
const ink = air > 0.5 ? '#10233c' : '#aebbd0'
const fov = 32
const radii = [0.25, 0.6, 1.2, 2.5]
const ages = [0.03, 0.08, 0.16, 0.3, 0.5, 0.8, 1.2, 1.7]
const cell = { w: 180, h: 200, span: 11 }

interface Hull {
  x: number
  y: number
  radius: number
  height: number
}
// Each view is centred on a height of world units.
interface View {
  x: number
  y: number
  w: number
  h: number
  height: number
  hulls: readonly Hull[]
  bursts: readonly Burst[]
}

function canvasStage(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = required(canvas.getContext('2d'))
  return {
    canvas,
    clear() {
      g.fillStyle = backdrop
      g.fillRect(0, 0, w, h)
    },
    draw(v: View) {
      const scale = v.h / v.height
      g.save()
      g.beginPath()
      g.rect(v.x, v.y, v.w, v.h)
      g.clip()
      g.translate(v.x + v.w / 2, v.y + v.h / 2)
      for (const hull of v.hulls) {
        const x = (hull.x - hull.radius) * scale,
          width = 2 * hull.radius * scale
        const shade = g.createLinearGradient(x, 0, x + width, 0)
        shade.addColorStop(0, '#8d949c')
        shade.addColorStop(0.35, panel.ivory)
        shade.addColorStop(1, '#5d6570')
        g.fillStyle = shade
        g.fillRect(x, (-hull.y - hull.height / 2) * scale, width, hull.height * scale)
      }
      for (const b of v.bursts) {
        g.save()
        g.translate(b.x * scale, -b.y * scale)
        drawBurst(g, b, scale)
        g.restore()
      }
      g.restore()
    },
  }
}

function glStage(w: number, h: number) {
  const canvas = document.createElement('canvas')
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(1)
  renderer.setSize(w, h, false)
  renderer.setClearColor(backdrop)
  renderer.autoClear = false
  renderer.setScissorTest(true)
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight(0xffffff, 0x38414f, 2.2))
  const sun = new T.DirectionalLight(0xffffff, 1.6)
  sun.position.set(-3, 2, 5)
  scene.add(sun)
  const camera = new T.PerspectiveCamera(fov, 1, 0.1, 5000)
  const layer = impactBursts(scene)
  const material = new T.MeshLambertMaterial({ color: panel.ivory })
  const geometry = new T.CylinderGeometry(1, 1, 1, 40)
  const hulls: T.Mesh[] = []
  return {
    canvas,
    clear() {
      renderer.setViewport(0, 0, w, h)
      renderer.setScissor(0, 0, w, h)
      renderer.clear()
    },
    draw(v: View) {
      while (hulls.length < v.hulls.length) {
        const mesh = new T.Mesh(geometry, material)
        hulls.push(mesh)
        scene.add(mesh)
      }
      hulls.forEach((mesh, i) => {
        const hull = v.hulls[i]
        mesh.visible = !!hull
        if (!hull) return
        mesh.position.set(hull.x, hull.y, 0)
        mesh.scale.set(hull.radius, hull.height, hull.radius)
      })
      camera.aspect = v.w / v.h
      camera.position.set(0, 0, v.height / 2 / Math.tan((fov * Math.PI) / 360))
      camera.updateProjectionMatrix()
      layer.draw(v.bursts)
      renderer.setViewport(v.x, h - v.y - v.h, v.w, v.h)
      renderer.setScissor(v.x, h - v.y - v.h, v.w, v.h)
      renderer.render(scene, camera)
    },
  }
}

type Stage = ReturnType<typeof canvasStage>

function supportsWebGL() {
  return !!document.createElement('canvas').getContext('webgl2')
}

function mount(title: string, stage: Stage, labels?: (g: CanvasRenderingContext2D) => void) {
  const figure = document.createElement('figure')
  const caption = document.createElement('figcaption')
  caption.textContent = title
  figure.append(caption, stage.canvas)
  if (labels) {
    const overlay = document.createElement('canvas')
    overlay.width = stage.canvas.width
    overlay.height = stage.canvas.height
    overlay.className = 'overlay'
    labels(required(overlay.getContext('2d')))
    figure.append(overlay)
  }
  required(document.querySelector('main')).append(figure)
}

function stages(w: number, h: number) {
  const list: [string, Stage][] = [['Canvas', canvasStage(w, h)]]
  if (supportsWebGL()) list.unshift(['WebGL', glStage(w, h)])
  return list
}

// Every cell frames eleven part radii, so rows compare character and
// columns compare timing. The hull behind each burst matches the part.
function sheet() {
  const w = cell.w * ages.length,
    h = cell.h * radii.length
  for (const [name, stage] of stages(w, h)) {
    stage.clear()
    radii.forEach((radius, row) =>
      ages.forEach((age, column) =>
        stage.draw({
          x: column * cell.w,
          y: row * cell.h,
          w: cell.w,
          h: cell.h,
          height: (cell.span * radius * cell.h) / cell.w,
          hulls: [{ x: 0, y: 0, radius, height: radius * 9 }],
          bursts: [{ x: 0, y: 0, z: 0, radius, age, seed: 7 + row * 13, air }],
        }),
      ),
    )
    mount(`${name} · air ${air}`, stage, (g) => {
      g.font = '12px system-ui'
      g.fillStyle = ink
      radii.forEach((radius, row) =>
        ages.forEach((age, column) =>
          g.fillText(`r ${radius} m · ${age} s`, column * cell.w + 8, row * cell.h + 16),
        ),
      )
    })
  }
}

// A stack at one scale with staggered failures, to judge how much of the
// ship each burst hides.
const ship: Hull[] = [
  { x: 0, y: 0, radius: 1.25, height: 22 },
  { x: -1.85, y: -5, radius: 0.6, height: 9 },
  { x: 1.85, y: -5, radius: 0.6, height: 9 },
  { x: 0, y: -13.5, radius: 2.5, height: 5 },
]
const failures = [
  { x: 0, y: 4, z: 0, radius: 1.25, at: 0, seed: 3 },
  { x: -1.85, y: -4, z: 0, radius: 0.6, at: 0.12, seed: 11 },
  { x: 1.4, y: 8.5, z: 0, radius: 0.25, at: 0.2, seed: 29 },
  { x: 0, y: -13.5, z: 0, radius: 2.5, at: 0.3, seed: 41 },
  { x: 1.85, y: -7, z: 0, radius: 0.6, at: 0.42, seed: 57 },
]

function scene() {
  const w = 620,
    h = 700
  const list = stages(w, h)
  for (const [name, stage] of list) mount(`${name} · air ${air}`, stage)
  const frame = (time: number) => {
    const bursts = failures
      .map((f) => ({ ...f, age: time - f.at, air }))
      .filter((b) => b.age >= 0 && b.age <= 2)
    for (const [, stage] of list) {
      stage.clear()
      stage.draw({ x: 0, y: 0, w, h, height: 36, hulls: ship, bursts })
    }
  }
  if (fixed != null) return frame(fixed)
  const start = performance.now()
  const loop = (now: number) => {
    frame((((now - start) / 1000) % 3.2) - 0.3)
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}

// Share of an eleven-radius frame that a burst changes against the bare hull.
function coverage(stage: Stage, radius: number, age: number) {
  const size = 220
  const view = (bursts: Burst[]): View => ({
    x: 0,
    y: 0,
    w: size,
    h: size,
    height: cell.span * radius,
    hulls: [{ x: 0, y: 0, radius, height: radius * 9 }],
    bursts,
  })
  const read = (bursts: Burst[]) => {
    stage.clear()
    stage.draw(view(bursts))
    const copy = document.createElement('canvas')
    copy.width = copy.height = size
    const g = required(copy.getContext('2d'))
    g.drawImage(stage.canvas, 0, 0)
    return g.getImageData(0, 0, size, size).data
  }
  const bare = read([]),
    lit = read([{ x: 0, y: 0, z: 0, radius, age, seed: 5, air }])
  let touched = 0,
    hidden = 0
  for (let i = 0; i < bare.length; i += 4) {
    const change =
      Math.abs(lit[i] - bare[i]) + Math.abs(lit[i + 1] - bare[i + 1]) + Math.abs(lit[i + 2] - bare[i + 2])
    if (change > 24) touched++
    if (change > 240) hidden++
  }
  return { touched: touched / (size * size), hidden: hidden / (size * size) }
}

function probe() {
  return Object.fromEntries(
    stages(220, 220).map(([name, stage]) => [
      name,
      radii.map((radius) => ({
        radius,
        samples: [0.05, 0.15, 0.3, 0.6, 1, 1.5, 2].map((age) => ({
          age,
          ...coverage(stage, radius, age),
        })),
      })),
    ]),
  )
}

// Cost of a crowded breakup on this machine's renderer.
function timing(count = 64, frames = 120) {
  return stages(1280, 720).map(([name, stage]) => {
    const bursts = Array.from({ length: count }, (_, i) => ({
      x: ((i % 8) - 3.5) * 3,
      y: (Math.floor(i / 8) - 3.5) * 3,
      z: 0,
      radius: radii[i % 4],
      age: 0,
      seed: i,
      air,
    }))
    const view = { x: 0, y: 0, w: 1280, h: 720, height: 30, hulls: [], bursts }
    const start = performance.now()
    for (let i = 0; i < frames; i++) {
      for (const b of bursts) b.age = (i / frames) * 1.2
      stage.clear()
      stage.draw(view)
    }
    if (name === 'WebGL') stage.canvas.getContext('webgl2')?.finish()
    return { name, count, milliseconds: (performance.now() - start) / frames }
  })
}

if (mode === 'sheet') sheet()
else scene()
Object.assign(window, { bursts: { probe, timing }, ready: true })

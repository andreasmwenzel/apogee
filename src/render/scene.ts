import type { AscentView } from '../ascent/flight.ts'
import type { ModelDesign } from './rocket.ts'
import type { MapState, OwnedTraffic } from '../map/sandbox.ts'
import type { Loose, DragSource } from '../vehicle/loose.ts'
import { required } from '../required.ts'
import type { Pose } from './eva-motion.ts'
import { canopyColors, canopies } from './canopies.ts'
import { surfaceMotion } from '../flight/rotation.ts'
import { geometry, radial, parallel, mountHeight, mountId } from '../vehicle/assembly.ts'
import { paints, parts, type Design } from '../vehicle/parts.ts'
import { bellCenters } from './engine.ts'
import { canExchange } from '../fleet/rendezvous.ts'
import { egress } from './crew-lift.ts'
import { terrainAt } from '../world/surface.ts'
import { drawField } from './field-art.ts'
import { clamp, measure, tau, type Flight } from '../flight/sim.ts'
import { baySpace, looseFigures, type Bay } from './loose-parts.ts'
import { viewport } from './viewport.ts'
import { mapCamera } from '../map/camera.ts'
import { space, planet, landscape, random, atlas } from './worlds.ts'

export interface Camera {
  zoom: number
  azimuth: number
  tilt: number
  ease?: number
  framing?: number
  center?: number
  follow?: number
  minTilt?: number
  maxTilt?: number
}

export type RenderState = (MapState | AscentView) & {
  view: string
  camera: Camera
  config: Design
  site: number
  f: Flight | null
  count: number
  owned?: OwnedTraffic[]
  explorer?: string
  breakup?: number
  clean?: boolean
  bay?: Bay
  bayFrame?: { height: number; dx: number; dy: number } | null
  loose?: Loose[]
  floating?: Loose | null
  dragSource?: DragSource | null
}
interface Profile {
  config: ModelDesign
  f?: Flight | null
  view?: string
  camera?: Camera | null
  bay?: Bay
  dragSource?: DragSource | null
}

function sceneCanvas(id: string) {
  const element = document.getElementById(id)
  if (!(element instanceof HTMLCanvasElement)) throw new Error('Missing canvas #' + id)
  return element
}

export const chart = mapCamera()
const modelCanvas = sceneCanvas('model')
const pad = new Image(),
  sky = new Image()
pad.src = '/pad.png'
sky.src = '/sky.png'
export const view = viewport(modelCanvas, { pad, sky, atlas: required(atlas) })

// Only a saved vehicle opens on the pad. The hangar and expedition deck
// can draw immediately while textures for later flights load in parallel.
export function startupImages(site: number) {
  return site === 2 ? (view ? [pad, sky] : [sky]) : [required(atlas)]
}

export const canvas = sceneCanvas('scene'),
  g = required(canvas.getContext('2d'))
let fieldPick: ReturnType<typeof drawField>
export function pickEva(x: number, y: number) {
  return view ? view.pickEva(x, y) : fieldPick?.(x, y)
}
export let w: number, h: number
const rand = random(36),
  puffs = Array.from({ length: 60 }, () => [rand(), rand(), rand(), rand()])
export function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 2)
  w = canvas.clientWidth
  h = canvas.clientHeight
  canvas.width = Math.round(w * d)
  canvas.height = Math.round(h * d)
  g.setTransform(d, 0, 0, d, 0, 0)
  chart.size(w, h)
  g.imageSmoothingQuality = 'high'
}

// Canvas profile for browsers that cannot create a WebGL 2 context.
function fallback(s: Profile, x: number, y: number, height: number) {
  const { f } = s
  const config: ModelDesign = s.f?.hull ?? s.config
  const lifted = s.dragSource
  const paint = paints[config.paint]
  const count = f?.capsule ? 0 : (f?.stages.length ?? Infinity)
  const { height: length, rows, sideRank } = geometry(config, count)
  const scale = height / length
  g.save()
  g.translate(x, y)
  g.rotate(f?.pitch || 0)
  g.scale(scale, scale)
  g.translate(0, -length / 2)
  function shell(cx: number, top: number, bottom: number, r: number, tip = r, color = '#eef2fa') {
    g.beginPath()
    g.moveTo(cx - tip, top)
    g.lineTo(cx + tip, top)
    g.lineTo(cx + r, bottom)
    g.lineTo(cx - r, bottom)
    g.closePath()
    g.fillStyle = color
    g.fill()
    const shade = g.createLinearGradient(cx - r, 0, cx + r, 0)
    shade.addColorStop(0, '#112447bb')
    shade.addColorStop(0.3, '#33518655')
    shade.addColorStop(0.72, '#fffad922')
    shade.addColorStop(0.95, '#ffcc8c55')
    shade.addColorStop(1, '#3f293768')
    g.fillStyle = shade
    g.fill()
  }
  function engine(cx: number, r: number, height: number, bells = 1, scale = 1, side = false) {
    const firing =
      f?.thrust &&
      (!parallel(f.stages[0]) ||
        (side ? !f.stages[0].waiting && f.stages[0].fuel : !f.stages[0].airStart && f.stages[1].fuel))
    const vacuum = f && (!f.b.H || measure(f).alt > f.b.H * 0.45)
    const azimuth = s.camera?.azimuth ?? 0
    const positions = bellCenters(bells, scale)
      .map(({ x, z }) => ({
        x: cx + x * Math.cos(azimuth) - z * Math.sin(azimuth),
        depth: z * Math.cos(azimuth) + x * Math.sin(azimuth),
      }))
      .sort((a, b) => a.depth - b.depth)
    r *= scale
    for (const { x } of positions) {
      const y = length
      shell(x, y - height, y - 0.7 * height, 0.38 * r, 0.5 * r, '#ad724c')
      // Curved skirt, three reinforcement bands and a recessed exit.
      const width = (t: number) => r * (1 - 0.24 * t - 0.42 * t * t)
      for (let i = 6; i >= 0; i--) {
        const t = i / 7,
          base = y - 0.7 * height * t
        shell(x, base - 0.1 * height, base + 0.002, width(t), width(t + 1 / 7), '#566780')
        if (i % 2 === 1)
          shell(x, base - 0.026 * height, base + 0.017 * height, width(t) + 0.02, width(t), '#b8c2ce')
      }
      g.beginPath()
      g.ellipse(x, y, r, r * 0.12, 0, 0, Math.PI * 2)
      g.fillStyle = firing ? '#ffad63' : '#15131a'
      g.fill()
      g.lineWidth = 0.04 * r
      g.strokeStyle = '#c6ccd4'
      g.stroke()
      if (!firing) continue
      const end = y + r * (vacuum ? 17 : 13) * Math.sqrt(f.throttle)
      const flame = g.createLinearGradient(0, y, 0, end)
      flame.addColorStop(0, '#fffff2')
      flame.addColorStop(0.22, vacuum ? '#95dfff' : '#ffce7a')
      flame.addColorStop(1, vacuum ? '#407aff00' : '#ff481900')
      g.fillStyle = flame
      g.beginPath()
      g.moveTo(x - r * 0.88, y)
      g.lineTo(x + r * 0.88, y)
      const spread = vacuum ? r * 1.9 : 0
      g.lineTo(x + spread, end)
      g.lineTo(x - spread, end)
      g.fill()
      glow(x, y, r * 1.7, vacuum ? '#a4ddffcc' : '#ffb73dcc')
    }
  }
  // Record side parts in draw order for picking on Canvas.
  const sides: Bay['sides'] = s.view === 'build' ? [] : undefined
  if (s.bay && sides) s.bay.sides = sides
  const ink = '#14213a'
  for (const { n, p, base, top, i } of rows) {
    if (lifted?.i != null && lifted.j == null && i >= lifted.i) continue
    const a = length - top,
      b = length - base
    if (p.slot === 'engine') {
      if (base > 0) shell(0, a, b, 1.045, 1.045, '#384459')
      else {
        const height = p.bells > 1 ? 0.8 : 0.68 + p.r * 0.4
        shell(0, a, b - height, 0.97, 1.03, ink)
        engine(0, p.r, height, p.bells)
      }
    }
    if (n.slot === 'upper') {
      shell(0, a, b, 1)
      shell(0, b - 0.56, b, 1, 1, ink)
      for (let j = -2; j <= 2; j++) shell(j * 0.38, b - 0.99, b - 0.57, 0.13, 0.13, ink)
      if (base === 0.81) engine(0, 0.73, base)
    }
    if (p.slot !== 'tank' && p.slot !== 'upper') continue
    if (n.slot === 'tank' && !config.sideOnly) {
      shell(0, a, b, 1)
      shell(0, a + 0.1, a + 0.35, 1, 1, paint)
      shell(0, b - 1.18, b, 1, 1, ink)
      shell(0, b - 0.55, b - 0.32, 1, 1, paint)
      g.fillStyle = ink
      g.font = 'bold .38px sans-serif'
      g.textAlign = 'center'
      Array.from('APOGEE').forEach((letter, i) =>
        g.fillText(letter, 0, a + 0.98 + i * Math.min(0.45, p.length / 6)),
      )
    }
    for (const [j, m] of n.sides.entries()) {
      if (m.slot === 'chute') continue
      const moving = lifted?.i === i && lifted.j === j
      if (moving && !lifted.engine) continue
      if (radial(m) && count < sideRank) continue
      function region(cx: number, top: number, bottom: number, radius: number, branchEngine = false) {
        sides?.push({
          node: i,
          sideIndex: j,
          slot: m.slot,
          branchEngine,
          x: x + cx * scale,
          y: y + ((top + bottom - length) * scale) / 2,
          width: Math.max(14, 2 * radius * scale),
          height: Math.max(14, (bottom - top) * scale),
        })
      }
      for (let k = 0; k < m.copies; k++) {
        const angle = m.angle + (2 * Math.PI * k) / m.copies - (s.camera?.azimuth ?? 0)
        const pos = b - mountHeight(p, m.at)
        if (m.slot === 'utility') {
          if (Math.cos(angle) > -0.15) {
            const cx = Math.sin(angle) * 1.15
            const equipment = parts.utility[m.index]
            if (equipment.shape === 'rcs') {
              shell(cx, pos - 0.35, pos + 0.35, 0.13, 0.13, ink)
              shell(cx, pos - 0.12, pos + 0.12, 0.35, 0.35, ink)
              const jet = f?.jets?.[mountId(i, j, k)]
              if (jet) {
                g.save()
                g.translate(cx, pos)
                g.strokeStyle = '#a2edff'
                g.lineWidth = 0.14
                for (const [dx, dy] of [
                  [-jet[0] * Math.cos(angle), 0],
                  [0, jet[1]],
                  [-jet[2] * Math.sin(angle), 0],
                ]) {
                  g.beginPath()
                  g.moveTo(0, 0)
                  g.lineTo(dx * 1.6, dy * 1.6)
                  g.stroke()
                }
                g.restore()
              }
            }
            if (equipment.shape === 'wheel') {
              const radius = equipment.radius
              for (const [scale, color] of [
                [1, ink],
                [0.92, '#ec984f'],
                [0.74, ink],
                [0.33, '#bcc8d8'],
              ] as const) {
                g.beginPath()
                g.ellipse(
                  cx,
                  pos,
                  radius * scale * Math.max(0.42, Math.cos(angle)),
                  radius * scale,
                  0,
                  0,
                  Math.PI * 2,
                )
                g.fillStyle = color
                g.fill()
              }
              region(cx, pos - radius, pos + radius, radius)
              continue
            }
            shell(cx, pos - 0.25, pos + 0.25, 0.19, 0.18, '#7499bc')
            region(cx, pos - 0.25, pos + 0.25, 0.19)
          }
        } else if (m.slot === 'fins') {
          const r = parts.fins[m.index].width
          const cx = Math.sin(angle) * (1 + r / 2)
          shell(cx, pos - parts.fins[m.index].height + 0.95, pos + 0.95, r / 2, 0.04, paint)
          region(cx, pos - parts.fins[m.index].height + 0.95, pos + 0.95, r / 2)
        } else if (Math.cos(angle) > -0.65) {
          const cx = Math.sin(angle) * 1.85
          const end = length - Math.max(0.06, base - 1.2 + (m.at - 0.5) * p.length)
          const start =
            end -
            (m.slot === 'tank'
              ? parts.tank[m.index].length
              : Math.max(1.2, p.length + parts.boost[m.index].offset)) -
            1.6
          region(cx, start - 1.65, end - 0.78, 0.7)
          shell(cx, start - 1.65, start, 0.7, 0.04, paint)
          shell(cx, start, end - 0.78, 0.7)
          shell(cx, end - 1.65, end - 0.78, 0.7, 0.7, ink)
          if (m.separator != null && m.separator >= 0) {
            const offset = cx * 0.6
            shell(offset, pos - 0.58, pos + 0.58, 0.18, 0.18, ink)
            for (const k of [-0.35, 0, 0.35])
              shell(offset, pos + k - 0.08, pos + k + 0.08, 0.2, 0.2, '#ffbd40')
          }
          if (!moving && (m.slot === 'boost' || m.engine != null)) {
            g.save()
            g.translate(0, end - length)
            region(cx, end - 0.9, end, 0.51, m.slot === 'tank')
            const motor = m.engine == null ? undefined : parts.engine[m.engine]
            engine(cx, motor?.r ?? parts.boost[m.index].r * 0.8, 0.8, motor?.bells, motor ? 0.78 : 1, true)
            g.restore()
          }
        }
      }
    }
  }
  const pod = rows.find((r) => r.n.slot === 'pod')?.size
  if (pod && !config.sideOnly && !(lifted?.i === 0 && lifted.j == null)) {
    shell(0, 0, 0.72, 0.4, 0.045)
    shell(0, 0.68, 1, 0.56, 0.4, paint)
    shell(0, 1, pod - 0.26, 1, 0.56)
    shell(0, 1.62, 2.11, 0.83, 0.75, ink)
    for (const j of [-1, 0, 1]) shell(j * 0.48, 1.7, 2.02, 0.18, 0.16, '#6398c5')
    shell(0, pod - 0.26, pod, 1.02, 1.02, ink)
  }
  for (const row of rows) {
    if (lifted?.i != null && row.i >= lifted.i && lifted.j == null) continue
    const above = rows[row.i - 1]?.n
    if (above?.separator != null && above.separator >= 0) {
      const a = length - row.top
      shell(0, a, a + 0.32, 1.1, 1.1, ink)
      shell(0, a + 0.08, a + 0.24, 1.12, 1.12, above.separator === 2 ? '#73e3c8' : '#ffbd40')
    }
  }
  if (pod)
    for (const [j, m] of rows[0].n.sides.entries()) {
      if (lifted?.i === 0 && (lifted.j == null || lifted.j === j)) continue
      if (m.slot !== 'chute') continue
      const radial = parts.chute[m.index].radial && !config.sideOnly
      const drogue = parts.chute[m.index].drogue && !config.sideOnly
      for (const cx of radial ? [-1.06, 1.06] : [0]) {
        const cy = radial ? pod - 0.95 : drogue ? 1.04 : 0.42
        const r = radial ? 0.26 : drogue ? 0.8 : 0.55
        const h = drogue ? 0.17 : 0.42
        shell(cx, cy - h, cy + h, r, r * 0.86, ink)
        shell(cx, cy - h * 0.78, cy + h * 0.78, r, r * 0.9, canopyColors[m.index])
        shell(cx, cy - h * 0.14, cy + h * 0.14, r, r)
        sides?.push({
          node: 0,
          sideIndex: j,
          slot: 'chute',
          x: x + cx * scale,
          y: y + (cy - length / 2) * scale,
          width: Math.max(14, scale * r * 2),
          height: Math.max(14, scale * h * 2),
        })
      }
    }
  if (f?.gear) {
    for (const side of [-1, 1]) {
      g.strokeStyle = '#bcccdc'
      g.lineWidth = 0.13
      g.beginPath()
      g.moveTo(side, length - 2.25)
      g.lineTo(side * 2.32, length)
      g.lineTo(side, length - 1)
      g.stroke()
      shell(side * 2.32, length - 0.12, length, 0.31, 0.24, ink)
    }
  }
  if (f)
    for (const panel of canopies(f)) {
      g.save()
      const flow = surfaceMotion(f, measure(f))
      g.rotate(Math.atan2(-flow.vt, -flow.vr) - f.pitch - panel.angle)
      const radius = 5 * panel.scale,
        top = -9 * panel.length
      g.lineWidth = 0.035
      g.strokeStyle = '#fff5e4'
      for (let i = -4; i <= 4; i++) {
        const left = (i * radius) / 4
        g.beginPath()
        g.moveTo(0, 0)
        g.lineTo(left, top)
        g.stroke()
        if (i === 4) continue
        const right = ((i + 1) * radius) / 4
        const edge = (x: number) => top - 0.6 * Math.sqrt(Math.max(0, radius * radius - x * x))
        g.beginPath()
        g.moveTo(left, edge(left))
        g.lineTo(right, edge(right))
        g.lineTo(right, top)
        g.quadraticCurveTo((left + right) / 2, top - 0.4, left, top)
        g.fillStyle = i % 2 ? canopyColors[panel.index] : '#fff4dc'
        g.fill()
      }
      g.restore()
    }
  g.restore()
}
function glow(x: number, y: number, r: number, color: string) {
  const a = g.createRadialGradient(x, y, 0, x, y, r)
  a.addColorStop(0, color)
  a.addColorStop(1, color.slice(0, 7) + '00')
  g.fillStyle = a
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function smoke(y: number, t: number, p: number, scale: number) {
  for (const [a, b, c, d] of puffs) {
    const age = (a + t * 0.43) % 1
    const x = w * 0.5 + (b > 0.5 ? 1 : -1) * (age * 0.37 + 0.03) * h * scale
    const yy = y - (age * c * 0.16 - 0.03) * h * scale
    g.globalAlpha = Math.min(1, p) * (1 - age) * 0.86
    glow(x, yy, h * (0.05 + 0.12 * d * age) * scale, age < 0.24 ? '#fff6d6ff' : '#e1d7ccff')
  }
  g.globalAlpha = 1
}
const ease = (x: number) => {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let lastView: number | undefined
export function draw(s: RenderState, time: number, pose?: Pose) {
  modelCanvas.hidden = s.view === 'map'
  if (!modelCanvas.hidden && canvas.style.cursor && !s.f?.eva) canvas.style.cursor = ''
  if (s.view === 'map') return chart.draw(g, s, view?.renderMap)
  const f = s.f,
    b = f?.b || s.bodies[s.site],
    compact = w < 760
  const ship =
    view?.model(s).layout ??
    geometry(f?.hull ?? s.config, f?.fieldTrip ? Infinity : f?.capsule ? 0 : f?.stages.length)
  g.clearRect(0, 0, w, h)
  if (s.view === 'build') {
    const x = compact ? w * 0.5 : w < 1000 ? w * 0.68 : w * 0.52,
      y = h * (compact ? 0.26 : 0.47)
    const bg = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.66)
    bg.addColorStop(0, '#263d59')
    bg.addColorStop(1, '#0a1221')
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#8bbbff12'
    g.beginPath()
    for (let i = x % 36; i < w; i += 36) {
      g.moveTo(i, 0)
      g.lineTo(i, h)
    }
    for (let i = y % 36; i < h; i += 36) {
      g.moveTo(0, i)
      g.lineTo(w, i)
    }
    g.stroke()
    // Keep the top of the stack and the hangar floor fixed when a branch
    // is removed. Smaller vessels continue to use the same camera distance.
    const frameHeight = Math.max(ship.height, s.bayFrame?.height ?? 0)
    const unit = (h * (compact ? 0.345 : 0.67) * s.camera.zoom) / Math.max(9, frameHeight)
    const space = baySpace(w, h, canvas.getBoundingClientRect().top)
    const dx = (s.bayFrame?.dx ?? 0) * space.width
    const dy = (s.bayFrame?.dy ?? 0) * space.height
    s.bay = {
      config: s.config,
      x: x + dx,
      y: y + dy - ((frameHeight - ship.height) * unit) / 2,
      unit,
      space,
      figures: [],
      frameHeight,
      dx,
      dy,
    }
    s.bay.figures = looseFigures(s)
    g.strokeStyle = '#accdf151'
    g.setLineDash([6, 5])
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, h)
    g.stroke()
    g.setLineDash([])
    if (view) view.render(s, w, h, x, y, unit, 0)
    else {
      fallback(s, s.bay.x, s.bay.y, ship.height * unit)
      for (const { config, scale, x, y, cx, cy } of s.bay.figures) {
        const length = geometry(config).height
        fallback(
          { config, camera: config.sideOnly ? null : s.camera },
          x - cx * scale,
          y + (cy - length / 2) * scale,
          length * scale,
        )
      }
    }
    return
  }
  const m = f ? measure(f) : null,
    alt = Math.max(0, m?.alt || 0)
  const zoom = s.camera.zoom,
    scale = zoom * (compact ? 0.81 : 1)
  const clearance = f && m ? Math.max(0, m.alt - terrainAt(b, m, f.t)) : 0
  const flightSize = ease(clearance / 28)
  const baseH =
    Math.min(h * (0.715 - 0.285 * flightSize), w * (compact ? 1.17 - 0.42 * flightSize : 0.94)) * scale
  const shipH = baseH * Math.min(1, ship.height / 17.3)
  // Fit the fixed-length lines and canopy above the vehicle, including short probes.
  const underCanopy = f?.chute && !f.landed
  const suspendedHeight = Math.min((h * 0.46) / (13 + ship.height / 2), w / 15) * ship.height * scale
  const padY =
    b.id === 2
      ? h * (compact ? 0.47 : 0.46) + shipH / 2
      : h * (compact ? 0.75 : 0.819) +
        clamp((zoom - 1) * 0.33, -0.055, 0.26) * h -
        flightSize * h * (compact ? 0.14 : 0.18)
  if (view) {
    const flying = 0.35 * ease(clearance / 70) + 0.65 * ease(clearance / 1050)
    const cam = s.camera
    const easeFactor = (cam.ease =
      !f || reduced.matches || !lastView ? 1 : 1 - Math.exp(-Math.max(0, time - lastView) * 7))
    lastView = time
    const framing = f?.fieldTrip
      ? null
      : f?.landed
        ? 0.42
        : (f?.stages.length ?? Infinity) <= 1 && ship.height < 8
          ? 0.245
          : null
    const tracked = shipH * (1 - 0.285 * flying)
    const height = underCanopy
      ? suspendedHeight
      : framing
        ? tracked + (Math.min(h * framing, w * 0.6) * scale - tracked) * (f?.landed ? 1 : flightSize)
        : tracked
    const center =
      (h * (compact ? 0.47 : 0.46) - flightSize * h * 0.036) * (1 - flying) +
      h * (compact ? 0.443 : 0.465) * flying
    // Filter the tracking distance, leaving the player's zoom and orbit
    // independent of automatic changes at staging and touchdown.
    const blend = (from: number | undefined, to: number) =>
      from == null ? to : from + (to - from) * easeFactor
    cam.framing = blend(cam.framing, height / (scale * ship.height * h))
    cam.center = blend(cam.center, f?.landed ? 0.49 : f?.chute ? 0.64 : center / h)
    let x = w / 2,
      y = h * cam.center
    if (f?.thrust && !reduced.matches) {
      const shake = f.throttle * (2.6 * Math.exp(-alt / 26) + 0.8 * clamp(f.q / 30000))
      x += shake * (0.6 * Math.sin(f.t * 38) + 0.4 * Math.cos(f.t * 67))
      y += shake * (Math.sin(f.t * 49) + 0.35 * Math.sin(f.t * 79))
    }
    view.render(s, w, h, x, y, cam.framing * scale * h, alt, m ?? undefined, pose)
    return
  }
  const skyFade = ease((alt - 50) / 470)
  const ratio = alt / (b.H || 2800)
  const clearAir = ease((ratio - 0.055) / 0.235)
  const spaceFade = ease((ratio - 0.3) / 0.48)
  if (spaceFade > 0 || b.id !== 2) {
    space(g, w, h, -(((m?.angle || 0) * w) / tau))
  }
  if (clearAir > 0) {
    g.globalAlpha = 1 - spaceFade
    const gradient = g.createLinearGradient(0, 0, 0, 0.72 * h)
    gradient.addColorStop(0, '#071946')
    gradient.addColorStop(1, '#58aef7')
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)
    g.globalAlpha = 1
    planet(g, b, w / 2, h * 1.7, h)
  }
  if (b.id === 2 && clearAir < 1 && sky.complete && sky.naturalWidth) {
    g.globalAlpha = 1 - clearAir
    const H = Math.max(h, w / 1.78) * 1.16,
      W = H * 1.78
    g.drawImage(sky, (w - W) / 2, (h - H) * (1 - clamp(alt / 22000)), W, H)
    g.globalAlpha = 1
  }
  const drawVehicle = () => {
    const size = Math.min(ship.height, 9)
    fallback(s, 0, -size / 2, size)
  }
  if (f?.landed && b.id === 2) {
    fieldPick = drawField(
      g,
      f,
      w,
      h,
      {
        height: ship.height,
        y: padY,
        unit: shipH / ship.height,
        ride: f.fieldTrip ? egress(f, ship, reduced.matches) : null,
        vehicle: (x, y, unit) =>
          fallback({ config: f.config }, x, y - (unit * ship.height) / 2, unit * ship.height),
      },
      s.explorer,
      zoom,
      pose,
      drawVehicle,
    )
    return
  }
  if (f?.landed) {
    landscape(g, b, w, h, false)
    if (b.parent) planet(g, s.bodies[b.parent], w * 0.63, h * 0.2, h * 0.07)
    fieldPick = drawField(g, f, w, h, null, s.explorer, zoom, pose, drawVehicle)
    return
  }
  const lift = (alt * shipH) / 49,
    follow = Math.max(0, lift - h * 0.022)
  if (skyFade < 1) {
    const H = Math.max(h * scale, padY / 0.835)
    const y = padY - H * 0.835 + Math.min(follow, h * 1.12)
    g.save()
    g.globalAlpha = 1 - skyFade
    if (b.id === 2) {
      const unit = baseH / Math.max(17.3, ship.height)
      drawField(g, null, w, h, { launch: true, unit, y: padY + follow })
    } else {
      g.translate(w / 2, y)
      g.scale(scale, scale)
      g.translate(-w / (2 * scale), 0)
      landscape(g, b, w / scale, h)
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    }
    glow(w / 2, padY + follow, shipH * 0.128, '#1320387d')
    g.fillStyle = '#0a1023bf'
    g.beginPath()
    g.ellipse(w / 2, padY + follow, shipH * 0.19, shipH * 0.014, 0, 0, tau)
    g.fill()
    g.restore()
  }
  if (b.children.length && b.id !== 2 && alt < 20000) planet(g, b.children[0], w * 0.72, h * 0.21, h * 0.054)
  if (b.parent)
    planet(
      g,
      s.bodies[b.parent],
      w * (compact ? 0.8 : 0.717),
      h * (compact ? 0.32 : 0.19),
      h * (compact ? 0.065 : 0.092),
    )
  const flying = 0.35 * ease(clearance / 70) + 0.65 * ease(clearance / 1050),
    height = underCanopy ? suspendedHeight : shipH * (1 - 0.285 * flying)
  const lowCenter = padY - shipH / 2 - Math.min(lift, h * 0.022)
  const center = underCanopy ? h * 0.64 : lowCenter * (1 - flying) + h * (compact ? 0.443 : 0.465) * flying
  const t = f?.t || time
  const partner = f && s.owned?.find((o) => canExchange(f, o))
  if (f && partner) {
    const other = partner.at(f.t)
    const gap = Math.min(w * 0.13, height * 0.7)
    for (const [id, ship, side] of [
      ['ownTag', s, -1],
      ['otherTag', { f: other, config: other.config }, 1],
    ] as const) {
      const x = w / 2 + side * gap
      fallback(ship, x, center, gap * 1.32)
      const tag = document.getElementById(id)
      if (tag) {
        tag.style.left = x + 'px'
        tag.style.top = center + 'px'
      }
    }
  } else fallback(s, w / 2, center, height)
  if (f && alt < 90 && f.thrust) smoke(padY + follow, t, Math.min(f.t * 5, 1), scale)
  if (s.count && s.count < 1) smoke(padY, time, 1 - s.count, scale)
}

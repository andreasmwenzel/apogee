import { distantLight } from './orbital-light.ts'
import type { StationStatus } from '../cooperative/protocol.ts'
import { visibleDebris } from '../cooperative/debris-view.ts'
import { canvasReleased } from './released.ts'
import { canvasWreck } from './wreck.ts'
import { trailHistory } from './trails.ts'
import { cameraSubject, groupFrame, pilotLabel, visiblePeer } from './crew-camera.ts'
import { crewOffset } from './crew-offset.ts'
import { localScale } from '../world/ground.ts'
import type { Companion } from '../cooperative/client.ts'
import type { Models, Paint } from './palette.ts'
import { setProjection } from './part-inspection.ts'
import type { AscentView } from '../ascent/flight.ts'
import { drawCanvasVehicle, glow } from './canvas-vehicle.ts'
import type { MapState, OwnedTraffic } from '../map/sandbox.ts'
import type { MountPreview } from '../vehicle/attachment.ts'
import type { BayFrame, Loose, DragSource } from '../vehicle/loose.ts'
import { required } from '../required.ts'
import type { Pose } from './eva-motion.ts'
import { pickPart } from '../vehicle/attachment.ts'
import { anchors } from '../vehicle/assembly.ts'
import { geometry } from '../vehicle/assembly.ts'
import type { Design } from '../vehicle/parts.ts'
import { canExchange } from '../fleet/rendezvous.ts'
import { egress } from './crew-lift.ts'
import { terrainAt } from '../world/surface.ts'
import { drawField } from './field-art.ts'
import { clamp, measure, tau, type Flight } from '../flight/sim.ts'
import { baySpace, looseFigures, type Bay } from './loose-parts.ts'
import { viewport } from './viewport.ts'
import { mapCamera } from '../map/camera.ts'
import { space, planet, landscape, drawPlatform, random, atlas } from './worlds.ts'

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
  bayFocus?: { x: number; y: number }
}

export type RenderState = (MapState | AscentView) & {
  view: string
  camera: Camera
  config: Design
  site: number
  f: Flight | null
  shared?: {
    station?: StationStatus
    vessel?: number
    pad: number
    camera?: string
    tags?: boolean
    wreckAge?: number
  }
  companions?: Companion[]
  owned?: OwnedTraffic[]
  explorer?: string
  breakup?: number
  clean?: boolean
  bay?: Bay
  bayFrame?: BayFrame | null
  loose?: Loose[]
  mountPreview?: MountPreview
  floating?: Loose | null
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
export let view: ReturnType<typeof viewport> = null
let paint: Paint

// Static scenery bakes its paint into the meshes when the system opens.
export function initScene(models: Models) {
  paint = models.paint
  view = viewport(modelCanvas, { pad, sky, atlas: required(atlas) }, models)
}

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

function smoke(y: number, t: number, p: number, scale: number) {
  for (const [a, b, c, d] of puffs) {
    const age = (a + t * 0.43) % 1
    const x = w * 0.5 + (b > 0.5 ? 1 : -1) * (age * 0.37 + 0.03) * h * scale
    const yy = y - (age * c * 0.16 - 0.03) * h * scale
    g.globalAlpha = Math.min(1, p) * (1 - age) * 0.86
    glow(g, x, yy, h * (0.05 + 0.12 * d * age) * scale, age < 0.24 ? '#fff6d6ff' : '#e1d7ccff')
  }
  g.globalAlpha = 1
}
const ease = (x: number) => {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let lastView: number | undefined
const trails = trailHistory()
export function draw(s: RenderState, time: number, pose?: Pose) {
  modelCanvas.hidden = s.view === 'map'
  if (!modelCanvas.hidden && canvas.style.cursor && !s.f?.eva) canvas.style.cursor = ''
  if (s.view === 'map') return chart.draw(g, s, view?.renderMap)
  if (s.shared) {
    for (const el of document.querySelectorAll<HTMLElement>('.pilotTag')) el.hidden = true
    s = cameraSubject(s)
  }
  const group = view ? undefined : groupFrame(s, w, h)
  if (view) setProjection(view.project)
  else setProjection(() => undefined)
  const f = s.f,
    b = f?.b || s.bodies[s.site],
    compact = w < 760
  const ship =
    view?.model(s).layout ??
    geometry(f?.hull ?? s.config, f?.fieldTrip ? Infinity : f?.capsule ? 0 : f?.stages.length)
  g.clearRect(0, 0, w, h)
  if (s.view === 'build') {
    const { zoom, bayFocus } = s.camera
    const cx = w * (compact ? 0.5 : w < 1000 ? 0.68 : 0.52)
    const cy = h * (compact ? 0.26 : 0.47)
    const focus = zoom > 1 && bayFocus
    const x = focus ? cx + (cx - focus.x * w) * (zoom - 1) : cx
    const y = focus ? cy + (cy - focus.y * h) * (zoom - 1) : cy
    const bg = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.66)
    bg.addColorStop(0, '#263d59')
    bg.addColorStop(1, '#0a1221')
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#8bbbff12'
    g.beginPath()
    const grid = 36 * zoom
    for (let i = x % grid; i < w; i += grid) {
      g.moveTo(i, 0)
      g.lineTo(i, h)
    }
    for (let i = y % grid; i < h; i += grid) {
      g.moveTo(0, i)
      g.lineTo(w, i)
    }
    g.stroke()
    // Only an explicit camera reset fits the current stack to the bay.
    const frame = s.bayFrame
    const frameHeight = frame?.height ?? (ship.rows.length ? ship.height : 9)
    const offsetY = ship.rows.length ? (frame?.top ?? frameHeight / 2) - ship.height / 2 : 0
    const baseUnit = (h * (compact ? 0.345 : 0.67)) / Math.max(9, frameHeight)
    const unit = baseUnit * zoom
    const space = baySpace(w, h, canvas.getBoundingClientRect().top)
    s.bay = {
      config: s.config,
      origin: { x, y },
      x: x + (frame?.x ?? 0) * unit,
      y: y - offsetY * unit,
      offsetY,
      unit,
      space,
      figures: [],
      frameHeight,
    }
    s.bay.figures = looseFigures(s)
    if (!view && ship.rows.length) {
      g.strokeStyle = '#accdf151'
      g.setLineDash([6, 5])
      g.beginPath()
      g.moveTo(s.bay.x, 0)
      g.lineTo(s.bay.x, h)
      g.stroke()
      g.setLineDash([])
    }
    if (view) view.render(s, w, h, x, y, baseUnit, 0)
    else {
      drawCanvasVehicle(g, s, s.bay.x, s.bay.y, ship.height * unit)
      for (const { config, scale, x, y, cx, cy } of s.bay.figures) {
        const length = geometry(config).height
        drawCanvasVehicle(
          g,
          { config, camera: config.sideOnly ? null : s.camera },
          x - cx * scale,
          y + (cy - length / 2) * scale,
          length * scale,
        )
      }
    }
    if (document.getElementById('pipeTool')) {
      const bay = s.bay
      const pins = anchors(s.config)
      bay.pickPort = (x, y) => {
        const hit = pickPart(s, { x, y }, view)
        if (!hit || hit.branchEngine) return -1
        let best = -1,
          distance = Infinity
        for (const [i, pin] of pins.entries()) {
          if (pin.i !== hit.node || pin.j !== (hit.sideIndex ?? -1)) continue
          const point = bay.ports?.[i]
          if (!point) continue
          const d =
            hit.angle != null && pin.j >= 0
              ? -Math.cos(hit.angle - Math.atan2(pin.x, pin.z))
              : Math.hypot(x - point.x, y - point.y)
          if (d < distance) {
            best = i
            distance = d
          }
        }
        return best
      }
      bay.ports = pins.map(
        (p) =>
          view?.project(p.x, p.y, p.z) ?? {
            x: bay.x + unit * (p.x * Math.cos(s.camera.azimuth) - p.z * Math.sin(s.camera.azimuth)),
            y: bay.y + unit * (ship.height / 2 - p.y),
          },
      )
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
    group && !view
      ? group.units * Math.max(17.3, ship.height)
      : Math.min(h * (0.715 - 0.285 * flightSize), w * (compact ? 1.17 - 0.42 * flightSize : 0.94)) * scale
  // Hold the tracking shot through the entire release instead of zooming
  // into each smaller stage and losing the rest of the vehicle.
  const station = s.shared?.station
  const framingHeight =
    station && s.shared?.camera === 'crew-' + station.owner ? station.framingHeight : undefined
  const shipH = framingHeight
    ? (baseH * 1.5 * ship.height) / framingHeight
    : baseH * Math.min(1, ship.height / 17.3)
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
    const framing =
      framingHeight || f?.fieldTrip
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
  const skyFade = ease((clearance - 50) / 470)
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
    drawCanvasVehicle(g, s, 0, -size / 2, size)
  }
  if (f?.landed && b.id === 2) {
    fieldPick = drawField(
      paint,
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
          drawCanvasVehicle(g, { config: f.config }, x, y - (unit * ship.height) / 2, unit * ship.height),
      },
      s.explorer,
      zoom,
      pose,
      drawVehicle,
    )
    return
  }
  if (f?.landed) {
    landscape(g, b, w, h)
    if (b.parent) planet(g, s.bodies[b.parent], w * 0.63, h * 0.2, h * 0.07)
    fieldPick = drawField(paint, g, f, w, h, null, s.explorer, zoom, pose, drawVehicle)
    return
  }
  const lift = (clearance * shipH) / 49,
    follow = Math.max(0, lift - h * 0.022)
  if (skyFade < 1) {
    const H = Math.max(h * scale, padY / 0.835)
    const y = padY - H * 0.835 + Math.min(follow, h * 1.12)
    g.save()
    g.globalAlpha = 1 - skyFade
    if (b.id !== 2) {
      g.translate(w / 2, y)
      g.scale(scale, scale)
      g.translate(-w / (2 * scale), 0)
      landscape(g, b, w / scale, h)
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    }
    const unit = baseH / Math.max(17.3, ship.height)
    if (f || b.id === 2)
      drawField(paint, g, f, w, h, { launch: true, unit, y: padY + follow, crewPad: s.shared?.pad })
    else drawPlatform(g, w / 2, padY + follow, 11 * unit)
    glow(g, w / 2, padY + follow, shipH * 0.128, '#1320387d')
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
    height = group ? shipH : underCanopy ? suspendedHeight : shipH * (1 - 0.285 * flying)
  const lowCenter = padY - shipH / 2 - Math.min(lift, h * 0.022)
  const center = group
    ? h / 2 + group.y * group.units
    : underCanopy
      ? h * 0.64
      : lowCenter * (1 - flying) + h * (compact ? 0.443 : 0.465) * flying
  const t = f?.t || time
  const focusX = w / 2 - (group ? group.x * group.units : 0)
  const wakeScale = height / ship.height
  trails(s, m ?? undefined, ship.height, (x, y, _z, size, alpha) => {
    const px = focusX + x * wakeScale,
      py = center - y * wakeScale,
      r = (size * wakeScale) / 2
    if (px < -r || px > w + r || py < -r || py > h + r) return
    g.globalAlpha = alpha
    glow(g, px, py, r, '#eadfce')
  })
  g.globalAlpha = 1
  if (s.shared)
    for (const peer of s.companions ?? []) {
      const other = peer.at()
      if (other.b !== b) continue
      const { x, y, z } = crewOffset(peer, f, s.shared.pad)
      const unit = height / ship.height
      const offset = x * unit * localScale
      if (Math.abs(offset) > w * 2) continue
      const range = Math.hypot(x, y, z)
      if (range > 90000 || (f && !peer.pad && !visiblePeer(f, other))) continue
      if (s.shared.tags)
        pilotLabel(
          peer.id,
          (focusX + offset) / w,
          (center - y * localScale * unit - height * 0.55 - 8) / h,
          range,
          peer.stale,
        )
      if (range > 2000) {
        g.save()
        g.globalAlpha = f ? distantLight(f, other) : 1
        glow(g, focusX + offset, center - y * unit * localScale, 3, other.thrust ? '#ffdf94' : '#c6e6ff')
        g.restore()
        continue
      }
      const otherHeight = geometry(other.hull ?? other.config, other.capsule ? 0 : other.stages.length).height
      if (other.wreck) {
        canvasWreck(
          g,
          other,
          focusX + offset,
          center + ((ship.height - otherHeight) / 2 - y * localScale) * unit,
          otherHeight,
          unit,
        )
        continue
      }
      drawCanvasVehicle(
        g,
        { config: other.config, f: other },
        focusX + offset,
        center + ((ship.height - otherHeight) / 2 - y * localScale) * unit,
        unit * otherHeight,
      )
    }
  if (f && visibleDebris(f)?.length) canvasReleased(g, f, focusX, center, ship.height, wakeScale)
  const partner = f && s.owned?.find((o) => canExchange(f, o))
  if (f && partner) {
    const other = partner.at(f.t)
    const gap = Math.min(w * 0.13, height * 0.7)
    for (const [id, ship, side] of [
      ['ownTag', s, -1],
      ['otherTag', { f: other, config: other.config }, 1],
    ] as const) {
      const x = w / 2 + side * gap
      drawCanvasVehicle(g, ship, x, center, gap * 1.32)
      const tag = document.getElementById(id)
      if (tag) {
        tag.style.left = x + 'px'
        tag.style.top = center + 'px'
      }
    }
  } else if (f?.wreck)
    canvasWreck(g, f, focusX, center, ship.height, wakeScale, s.breakup ?? s.shared?.wreckAge)
  else drawCanvasVehicle(g, s, focusX, center, height)
  if (f && alt < 90 && f.thrust) smoke(padY + follow, t, Math.min(f.t * 5, 1), scale)
}

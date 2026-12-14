import { paints, parts } from './parts.js'
import { canExchange } from './rendezvous.js'
import { drawField } from './field-art.js'
import { clamp, measure, tau } from './sim.js'
import { viewport } from './viewport.js'
import { mapCamera } from './map.js'

export const chart = mapCamera()
const modelCanvas = document.querySelector('#model')
import { space, planet, landscape, random, atlas } from './worlds.js'
const pad = new Image(),
  sky = new Image()
pad.src = '/pad.png'
sky.src = '/sky.png'
export const view = viewport(modelCanvas, { pad, sky, atlas })
// Fade the upper edge into clear sky as the tracking camera leaves the pad.
let risingPad
function padLayer() {
  if (!risingPad) {
    risingPad = document.createElement('canvas')
    risingPad.width = pad.width
    risingPad.height = pad.height
    const c = risingPad.getContext('2d'),
      mask = c.createLinearGradient(0, 0, 0, 120)
    mask.addColorStop(0, 'transparent')
    mask.addColorStop(1, '#fff')
    c.drawImage(pad, 0, 0)
    c.globalCompositeOperation = 'destination-in'
    c.fillStyle = mask
    c.fillRect(0, 0, pad.width, pad.height)
  }
  return risingPad
}
export const canvas = document.querySelector('#scene'),
  g = canvas.getContext('2d')
export let w, h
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
function fallback(s, x, y, height) {
  const { f, config } = s
  const paint = paints[config.paint]
  const count = f?.capsule ? 0 : (f?.stages.length ?? (config.boost ? 3 : 2))
  const core = count > 1 ? (parts.tank[config.tank]?.length ?? 3) + 2 : 0
  const upper = count ? (parts.upper[config.upper]?.length ?? 1.35) + 0.6 : 0
  const pod = (parts.pod[config.pod]?.length ?? 1) * 1.65 + 1.7
  const length = core + upper + pod
  const scale = height / (f ? 17 : length)
  g.save()
  g.translate(x, y)
  g.rotate(f?.pitch || 0)
  g.scale(scale, scale)
  g.translate(0, -length / 2)
  function shell(cx, top, bottom, r, tip = r, color = '#eef2fa') {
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
  function engine(cx, r) {
    for (let i = 0; i < 6; i++) {
      const radius = r * (0.55 + i * 0.09)
      shell(
        cx,
        length - 0.9 + i * 0.15,
        length - 0.74 + i * 0.15,
        radius,
        radius - 0.07,
        i % 2 ? '#273043' : '#485670',
      )
    }
    if (!f?.thrust) return
    const y = length + 1 + f.throttle * 4
    const flame = g.createLinearGradient(0, length, 0, y)
    flame.addColorStop(0, '#ffffe8')
    flame.addColorStop(0.25, '#ffcf77')
    flame.addColorStop(1, '#ff481900')
    g.fillStyle = flame
    g.beginPath()
    g.moveTo(cx - r, length)
    g.lineTo(cx + r, length)
    g.lineTo(cx, y)
    g.fill()
    glow(cx, length, r * 2, '#ffb73dcc')
  }
  const ink = '#14213a'
  if (count === 3) {
    for (const side of [-1, 1]) {
      const cx = side * 1.68
      const start = pod + upper - 0.5
      shell(cx, start - 1.5, start, 0.64, 0.08)
      shell(cx, start, length - 0.9, 0.64)
      shell(cx, start + 0.18, start + 0.52, 0.65, 0.65, paint)
      shell(cx, length - 1.7, length - 0.9, 0.66, 0.66, ink)
      shell(cx, start + 0.65, length - 2, 0.08, 0.08, ink)
      engine(cx, 0.55)
    }
  }
  if (core) {
    const start = pod + upper
    if (config.fins) {
      const r = 1 + parts.fins[config.fins].width
      shell(0, length - 3, length - 0.96, r, 0.88, paint)
    }
    if (config.tank != null) {
      shell(0, start, length - 1, 1)
      for (const t of [0.02, 0.06, 0.54, 0.92])
        shell(0, start + core * t, start + core * t + 0.04, 1.01, 1.01, '#8997aa')
      shell(0, length - 2.2, length - 1, 1.01, 1.01, ink)
      shell(0, length - 2.5, length - 2.22, 1, 1, paint)
      g.fillStyle = ink
      g.font = 'bold .4px sans-serif'
      g.textAlign = 'center'
      Array.from('APOGEE').forEach((letter, i) => g.fillText(letter, 0, start + 1.48 + i * 0.45))
      glow(0, start + 0.93, 0.2, paint + 'ff')
    }
    if (config.engine != null) engine(0, 0.78)
  }
  if (count && config.upper != null) {
    const base = pod + upper
    shell(0, pod, base - 0.44, 1)
    shell(0, base - 0.46, base, 1, 1, ink)
    shell(0, pod + 0.44, pod + 0.54, 1, 1, '#8595ae')
    for (let j = -2; j <= 2; j++) shell(j * 0.38, base - 1, base - 0.45, 0.13, 0.13, ink)
  }
  if (config.pod != null) {
    shell(0, 0, 0.72, 0.4, 0.045)
    shell(0, 0.68, 1, 0.56, 0.4, paint)
    shell(0, 1, pod - 0.26, 1, 0.56)
    shell(0, 1.62, 2.11, 0.83, 0.75, ink)
    for (const j of [-1, 0, 1]) shell(j * 0.48, 1.7, 2.02, 0.18, 0.16, '#6398c5')
    shell(0, pod - 0.26, pod, 1.02, 1.02, ink)
  }
  g.restore()
}
function glow(x, y, r, color) {
  const a = g.createRadialGradient(x, y, 0, x, y, r)
  a.addColorStop(0, color)
  a.addColorStop(1, color.slice(0, 7) + '00')
  g.fillStyle = a
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function smoke(y, t, p, scale) {
  for (const [a, b, c, d] of puffs) {
    const age = (a + t * 0.43) % 1
    const x = w * 0.5 + (b > 0.5 ? 1 : -1) * (age * 0.37 + 0.03) * h * scale
    const yy = y - (age * c * 0.16 - 0.03) * h * scale
    g.globalAlpha = Math.min(1, p) * (1 - age) * 0.86
    glow(x, yy, h * (0.05 + 0.12 * d * age) * scale, age < 0.24 ? '#fff6d6ff' : '#e1d7ccff')
  }
  g.globalAlpha = 1
}
const ease = (x) => {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let lastView
export function draw(s, time) {
  modelCanvas.hidden = s.view === 'map'
  if (!modelCanvas.hidden && canvas.style.cursor) canvas.style.cursor = ''
  if (modelCanvas.hidden) return chart.draw(g, s, view?.renderMap)
  const f = s.f,
    b = f?.b || s.bodies[s.site],
    compact = w < 760
  const ship = view?.model(s) ?? { height: 17 }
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
    const height = h * (compact ? 0.381 : 0.698) * s.camera.zoom
    g.strokeStyle = '#accdf151'
    g.setLineDash([6, 5])
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, h)
    g.stroke()
    g.setLineDash([])
    if (view) view.render(s, w, h, x, y, height / ship.height, 0)
    else fallback(s, x, y, height)
    return
  }
  const m = f ? measure(f) : null,
    alt = Math.max(0, m?.alt || 0)
  const zoom = s.camera.zoom,
    scale = zoom * (compact ? 0.81 : 1)
  const flightSize = f ? ease(f.t / 1.6) : 0
  const baseH =
    Math.min(h * (0.715 - 0.285 * flightSize), w * (compact ? 1.17 - 0.42 * flightSize : 0.94)) * scale
  const shipH = (baseH * ship.height) / 17.3
  const lifted = f ? ease(f.t / 1.6) : 0
  const padY =
    h * (compact ? 0.75 : 0.819) +
    clamp((zoom - 1) * 0.33, -0.055, 0.26) * h -
    lifted * h * (compact ? 0.14 : 0.18)
  if (view) {
    const flying = 0.35 * ease(alt / 70) + 0.65 * ease(alt / 1050)
    const cam = s.camera
    cam.ease = !f || reduced.matches || !lastView ? 1 : 1 - Math.exp(-Math.max(0, time - lastView) * 7)
    lastView = time
    const framing = f?.landed ? 0.42 : f?.chute ? 0.145 : ship.count <= 1 ? 0.245 : null
    const height = framing ? Math.min(h * framing, w * 0.6) * scale : shipH * (1 - 0.285 * flying)
    const center =
      (h * (compact ? 0.47 : 0.46) - lifted * h * 0.036) * (1 - flying) +
      h * (compact ? 0.443 : 0.465) * flying
    // Filter the tracking distance, leaving the player's zoom and orbit
    // independent of automatic changes at staging and touchdown.
    const blend = (from, to) => (from == null ? to : from + (to - from) * cam.ease)
    cam.framing = blend(cam.framing, height / (scale * ship.height * h))
    cam.center = blend(cam.center, f?.landed ? 0.49 : f?.chute ? 0.64 : center / h)
    let x = w / 2,
      y = h * cam.center
    if (f?.thrust && !reduced.matches) {
      const shake = f.throttle * (2.6 * Math.exp(-alt / 26) + 0.8 * clamp(f.q / 30000))
      x += shake * (0.6 * Math.sin(f.t * 38) + 0.4 * Math.cos(f.t * 67))
      y += shake * (Math.sin(f.t * 49) + 0.35 * Math.sin(f.t * 79))
    }
    view.render(s, w, h, x, y, cam.framing * scale * h, alt, m)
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
  if (f?.landed && b.id === 2) return drawField(g, f, w, h)
  if (f?.landed && b.id !== 2) {
    landscape(g, b, w, h, false)
    if (b.parent) planet(g, s.bodies[b.parent], w * 0.63, h * 0.2, h * 0.07)
    drawField(g, f, w, h)
    return
  }
  const lift = (alt * shipH) / 49,
    follow = Math.max(0, lift - h * 0.022)
  if (skyFade < 1) {
    const H = Math.max(h * scale, padY / 0.835),
      W = Math.max(w, w * zoom, h * scale * (compact ? 1.4 : 1.58))
    const y = padY - H * 0.835 + Math.min(follow, h * 1.12)
    g.save()
    g.globalAlpha = 1 - skyFade
    if (b.id === 2 && pad.complete && pad.naturalWidth) {
      const x = (w - W) / 2
      if (y > 0) {
        g.fillStyle = '#06307b'
        g.fillRect(0, 0, w, y + H * 0.15)
        g.drawImage(padLayer(), x, y, W, H)
      } else g.drawImage(pad, x, y, W, H)
      if (y + H < h) {
        g.fillStyle = '#0b1629'
        g.fillRect(0, y + H - 1, w, h - y - H + 1)
      }
    } else if (b.id !== 2) {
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
  const flying = 0.35 * ease(alt / 70) + 0.65 * ease(alt / 1050),
    height = shipH * (1 - 0.285 * flying)
  const lowCenter = padY - shipH / 2 - Math.min(lift, h * 0.022)
  const center = lowCenter * (1 - flying) + h * (compact ? 0.443 : 0.465) * flying
  const t = f?.t || time
  const partner = s.owned?.find((o) => canExchange(f, o))
  if (partner) {
    const other = partner.at(f.t)
    const gap = Math.min(w * 0.13, height * 0.7)
    for (const [id, ship, side] of [
      ['ownTag', s, -1],
      ['otherTag', { f: other, config: other.config }, 1],
    ]) {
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

import { pads } from '../cooperative/pads.ts'
import type { Paint } from './palette.ts'
import { required } from '../required.ts'
import type { Flight } from '../flight/sim.ts'
import { liftPose, type Ride } from './crew-lift.ts'
import { legs, type Pose } from './eva-motion.ts'
import { suitedCrew } from '../crew.ts'
import { drawPlatform } from './worlds.ts'
import { surfaceRocks } from '../world/geology.ts'
import { groundPoint, localScale } from '../world/ground.ts'
import { terraSites, valleyFloor, seaLevel } from '../world/terra.ts'
import { apronRadius, gantry, hangar, liftX, tanks, portOffset, padVehicle } from '../world/spaceport.ts'

interface FieldPad {
  crewPad?: number
  ride?: Ride | null
  height?: number
  launch?: boolean
  y: number
  unit: number
  vehicle?: (x: number, y: number, unit: number) => void
}
// Shared orthographic projection for launch and EVA on Canvas.
function drawApron(
  paint: Paint,
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: number,
  auxiliary = false,
) {
  g.save()
  g.translate(x, y)
  g.scale(unit, unit)
  function box(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color
    g.fillRect(x - w / 2, y - h / 2, w, h)
  }
  function ring(r: number, color: string) {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(0, 0, r, r * 0.21, 0, 0, Math.PI * 2)
    g.fill()
  }
  const steel = '#526178',
    navy = '#202e45',
    silver = '#c6cfd9',
    stripe = paint.primary,
    rail = paint.dark
  if (!auxiliary) {
    box(-23, 0, 32, 1.2, steel)
    for (const { x, z } of tanks) {
      const base = z * 0.21
      g.fillStyle = silver
      g.beginPath()
      g.roundRect(x - 2, base - 5.4, 4, 5.4, [1.7, 1.7, 0.4, 0.4])
      g.fill()
      box(x, base - 3.9, 4, 0.44, stripe)
      box(x, base - 0.28, 4.2, 0.56, steel)
    }
    box(hangar.x, hangar.z * 0.21 - 2.8, 14, 5.6, silver)
    box(hangar.x, hangar.z * 0.21 - 5, 14, 0.4, stripe)
    for (const dx of [-3.5, 3.5]) box(hangar.x + dx, hangar.z * 0.21 - 2.1, 5.9, 4.2, steel)
  }
  for (const [r, color] of [
    [apronRadius, steel],
    [10.8, '#949da7'],
    [10.1, silver],
    [9.9, '#89949f'],
    [5.5, steel],
    [4.85, stripe],
    [4.71, steel],
    [4.25, navy],
  ] as const)
    ring(r, color)
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16
    box(4.45 * Math.sin(a), 0.94 * Math.cos(a), 0.09, 0.09, silver)
    if (i % 2) box(10.4 * Math.sin(a), 2.18 * Math.cos(a), 0.26, 0.07, '#ffc354')
  }
  g.translate(gantry.x, gantry.z * 0.21)
  for (const dx of [-1, 1]) box(dx, -7, 0.17, 14, silver)
  for (let i = 0; i < 7; i++) {
    box(0, -2 * i, 2.3, 0.16, steel)
    g.save()
    g.translate(0, -2 * i - 1)
    g.rotate(((i % 2 ? 1 : -1) * Math.PI) / 4)
    box(0, 0, 2.78, 0.14, i >= 5 ? stripe : steel)
    g.restore()
  }
  for (const level of [-12, -6]) {
    box(1.65, level, 6, 0.31, navy)
    for (let i = 0; i <= 6; i++) box(i - 1.35, level - 0.5, 0.05, 0.7, rail)
    box(1.65, level - 0.85, 6, 0.06, rail)
  }
  box(0, -13.32, 2.23, 1.44, silver)
  box(0, -13.42, 1.86, 0.58, navy)
  box(0, -14, 2.32, 0.16, stripe)
  g.restore()
}
// Orthographic field view for canvas-only devices. Coordinates match the EVA radar.
export function drawField(
  paint: Paint,
  g: CanvasRenderingContext2D,
  f: Flight | null,
  w: number,
  h: number,
  pad: FieldPad | null,
  explorer?: string,
  zoom = 1,
  pose?: Pose,
  drawVehicle?: () => void,
) {
  const terra = !f || f.b.id === 2
  const ride = pad?.ride ?? undefined
  const follow = pad?.launch ? 0 : (ride?.follow ?? 1)
  const port = f ? portOffset(f) : { x: 0, z: 0 }
  const depth = terra ? 0.21 : 0.31
  pose = pose && liftPose(pose, ride)
  const walk = pose ?? { x: 0, z: 0, cameraRise: 0 }
  const framing = 6 * Math.tanh(walk.cameraRise / 6)
  const scale = f?.eva
    ? Math.min(w / 6, h / Math.hypot(5, 1.44 * framing), Math.min(w / 13, h / 14) * Math.max(0.56, zoom))
    : terra
      ? Math.min(26, w / 22, h / 24)
      : Math.min(w / 25, h / 19)
  const unit = (pad?.unit ?? 0) * (1 - follow) + scale * follow
  const cx = w / 2 - walk.x * unit * follow,
    cy =
      (pad?.y ?? 0) * (1 - follow) +
      (h * 0.67 + ((ride?.height || 0) - walk.z * depth + walk.cameraRise - 0.37 * framing) * unit) * follow
  const targets: { id: string; x: number; z: number; left: number; right: number; top: number }[] = []
  function area(id: string, x: number, z: number, left: number, right: number, top: number) {
    targets.push({
      id,
      x: cx + x * unit,
      z: cy + z * unit * depth,
      left: left * unit,
      right: right * unit,
      top: top * unit,
    })
  }
  function ellipse(x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fill()
  }
  function line(x: number, y: number, a: number, b: number, width: number, color: string | CanvasGradient) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(a, b)
    g.lineWidth = width
    g.strokeStyle = color
    g.stroke()
  }
  function local(x: number, z: number, draw: () => void) {
    g.save()
    g.translate(cx + x * unit, cy + z * unit * depth)
    g.scale(unit, unit)
    g.lineCap = 'round'
    draw()
    g.restore()
  }
  const ink = '#182337',
    white = '#f3f5fa',
    stripe = paint.primary
  function crew() {
    if (!pose) return
    const { id, suit, accent, skin = '#f3f5fa' } = suitedCrew(explorer, paint.primary)
    const { t, rise, air, impact, speed, drive, turn, heading, breath, bank, look, lean } = pose
    const facing = Math.sin(heading)
    const hover = id === 'luma'
    const { feet, bob } = hover ? { bob: pose.hover } : legs(pose)
    g.save()
    g.globalAlpha *= 1 / (1 + 1.9 * rise)
    ellipse(-0.08, 0, 0.57 + air * 0.12, 0.125 + air * 0.05, '#11162490')
    g.restore()
    g.translate(0, -rise - bob)
    for (const side of [-1, 1]) {
      const x = side * 0.31
      line(x, -1.14, x, -0.87, 0.145, ink)
      line(x, -1.09, x, -1.045, 0.15, accent)
      const dx = -0.67 * pose.jetX,
        dy = 0.73 * pose.jetY - 0.21 * pose.jetZ
      if (Math.hypot(dx, dy) > 0.012) {
        const color = g.createLinearGradient(x, -0.87, x + dx, -0.87 + dy)
        color.addColorStop(0, '#ebffff')
        color.addColorStop(1, '#47e8ff00')
        line(x, -0.87, x + dx, -0.87 + dy, 0.107, color)
      }
    }
    if (hover) {
      for (let i = -2; i <= 2; i++) {
        const x = i * (0.116 + 0.043 * impact) + 0.069 * Math.sin(t * 3 + i) - 0.2 * facing * speed
        const y = -0.21 - 0.055 * Math.cos(t * 3.4 + i) - 0.16 * air
        g.beginPath()
        g.moveTo(i * 0.086, -0.73)
        g.quadraticCurveTo(x + 0.081 * Math.cos(t * 3 + i), -0.41, x, y)
        g.lineWidth = 0.068
        g.strokeStyle = skin
        g.stroke()
        ellipse(x, y, 0.046, 0.066, accent)
      }
    }
    if (id === 'vesper') {
      const x = 0.74 + 0.13 * Math.sin(t * 2) - 0.23 * facing * speed
      const y = -0.82 + 0.12 * Math.cos(t * 2.3) - 0.11 * drive - 0.13 * air
      g.beginPath()
      g.moveTo(0.12, -0.69)
      g.bezierCurveTo(0.68, -0.18, x + 0.1, -0.37, x, y)
      g.strokeStyle = skin
      g.lineWidth = 0.15
      g.stroke()
      ellipse(x, y, 0.09, 0.13, '#eadbff')
    }
    if (!hover)
      for (const side of [-1, 1]) {
        const foot = required(feet)[side === 1 ? 1 : 0]
        const x = side * (0.15 - 0.08 * facing ** 2)
        const knee = x - 0.31 * Math.sin(foot.hip) * facing
        const y = -0.732 + 0.31 * Math.cos(foot.hip)
        const ankle = x + foot.z * facing + side * 0.05 * air
        const bottom = bob - foot.y
        line(x, -0.732, knee, y, 0.239, suit)
        line(knee, y, ankle, bottom, 0.218, suit)
        ellipse((x + knee) / 2, (-0.732 + y) / 2, 0.129, 0.049, accent)
        ellipse(knee, y, 0.108, 0.088, '#46577a')
        g.save()
        g.translate(ankle, bottom)
        g.rotate(foot.pitch * facing)
        ellipse(0.043 * facing, 0.02, 0.14 + 0.044 * facing ** 2, 0.101, ink)
        g.restore()
      }
    g.translate(0, -0.732 - 0.008 * breath)
    g.rotate(lean * facing - bank)
    g.translate(0, 0.732)
    for (const side of [-1, 1]) {
      const swing = side * drive
      if (id === 'helion') {
        const y = -0.93 - air * 0.49 + swing * 0.19 + 0.05 * breath
        line(side * 0.31, -1.17, side * 0.81, y, 0.204, suit)
        ellipse(side * 0.81, y, 0.112, 0.119, ink)
      }
      const elbow = side * (0.391 + 0.13 * air) - swing * facing * 0.146
      const hand = side * (0.427 + 0.29 * air) - 0.21 * facing * swing + 0.06 * turn
      const wrist =
        -0.642 - air * (id === 'helion' ? 0.26 : 0.56) - 0.135 * speed + 0.078 * swing + 0.012 * breath
      line(side * 0.32, -1.112, elbow, -0.886 - 0.16 * air, 0.193, suit)
      line(elbow, -0.886 - 0.16 * air, hand, wrist, 0.18, suit)
      ellipse(side * 0.32, -1.138, 0.126, 0.135, suit)
      ellipse(side * 0.334, -1.058, 0.127, 0.048, accent)
      ellipse(hand, wrist + 0.016, 0.105, 0.114, ink)
    }
    ellipse(0, -0.961, 0.291, 0.388, suit)
    line(-0.193, -0.766, 0.193, -0.766, 0.085, ink)
    line(-0.2, -1.263, 0.2, -1.263, 0.072, accent)
    g.fillStyle = ink
    g.fillRect(-0.177, -1.18, 0.354, 0.228)
    line(-0.092, -1.106, 0.09, -1.106, 0.046, '#95fbff')
    for (const x of [-0.082, 0, 0.082]) ellipse(x, -1.014, 0.026, 0.018, accent)
    g.translate(0.055 * look, -1.598)
    g.rotate(bank * 0.65 - lean * 0.71 * facing + 0.03 * Math.sin(t * 1.49))
    if (id === 'terran') {
      ellipse(0, 0, 0.407, 0.367, white)
      ellipse(0, 0, 0.383, 0.306, ink)
      ellipse(0, 0, 0.337, 0.252, '#7b3315')
      ellipse(0, -0.064, 0.326, 0.18, '#ffad38')
      ellipse(-0.122, -0.16, 0.084, 0.032, '#fff8cf')
      return
    }
    if (id === 'nacre') {
      ellipse(0, 0, 0.441, 0.429, '#c5f8ff57')
      g.lineWidth = 0.022
      g.strokeStyle = '#c5f8ff'
      g.stroke()
      for (const side of [-1, 1])
        for (const y of [-1, 0, 1])
          line(
            side * 0.216,
            0,
            side * (0.372 - Math.abs(y) * 0.062),
            y * 0.173 + 0.026 * Math.sin(t * 3 + side),
            0.083,
            '#ff808e',
          )
    }
    if (id === 'vesper')
      for (const side of [-1, 1]) {
        g.fillStyle = skin
        g.beginPath()
        g.moveTo(side * 0.05, -0.168)
        g.lineTo(side * 0.36 + 0.045 * Math.sin(t * 3 + side), -0.481 + 0.061 * impact)
        g.lineTo(side * 0.32, 0)
        g.fill()
      }
    if (id === 'helion')
      for (let i = -6; i <= 6; i++) {
        const a = (i * Math.PI) / 10
        const length = 0.428 + 0.023 * Math.sin(t * 3.2 - i * 0.62) - 0.04 * impact
        line(0, 0, length * Math.sin(a), -length * Math.cos(a), 0.133, i % 2 ? accent : '#ffbf39')
      }
    ellipse(0, 0, 0.331, 0.305, skin)
    if (id === 'luma') {
      ellipse(0, -0.188, 0.46, 0.235 + 0.028 * Math.sin(t * 3), '#444fff')
      ellipse(0, -0.079, 0.455, 0.05, accent)
      for (const x of [-0.26, 0, 0.26]) ellipse(x, -0.24, 0.04, 0.042, accent)
    }
    const r = id === 'helion' ? 0.181 : 0.081
    for (const x of id === 'helion' ? [0] : [-0.135, 0.135]) {
      const y = id === 'luma' ? 0.067 : 0
      g.save()
      g.translate(facing * 0.092 + look * 0.08, y)
      g.scale(1, 0.05 + 0.95 * pose.blink)
      g.translate(0, -y)
      ellipse(x, y, r * 1.09, r * 1.16, id === 'vesper' ? accent : '#83ffff')
      ellipse(x, y, r * 0.86, r * 0.92, ink)
      ellipse(x - r * 0.29, y - r * 0.36, r * 0.24, r * 0.24, white)
      g.restore()
    }
    if (id === 'vesper') ellipse(0, 0.092, 0.04, 0.029, ink)
    if (id === 'nacre') ellipse(-0.146, -0.332, 0.073, 0.028, white)
  }
  function lander() {
    ellipse(-1, 0, 3, 0.4, '#0b172970')
    required(drawVehicle)()
  }
  if (terra && pad) {
    const horizon = (pad.y - 3 * pad.unit) * (1 - follow)
    g.save()
    g.beginPath()
    g.moveTo(0, h)
    for (let i = 0; i <= 60; i++) {
      const hill = (1 - follow) * unit * (0.6 + 0.39 * Math.sin(i * 0.27) + 0.17 * Math.cos(i * 0.62))
      g.lineTo((i * w) / 60, horizon - hill)
    }
    g.lineTo(w, h)
    g.closePath()
    g.clip()
    const sky = g.createLinearGradient(0, horizon - unit, 0, h)
    sky.addColorStop(0, '#507f68')
    sky.addColorStop(1, '#abb961')
    g.fillStyle = sky
    g.fillRect(0, 0, w, h)
    const origin = f ? groundPoint(f) : { x: 0, z: 0, stretch: 1 }
    const worldX = (x: number) => origin.x + x / origin.stretch
    const worldZ = (z: number) => origin.z + z
    // Project water from the same field as the ship and walker. Batch
    // adjacent wet samples on each scanline, including offshore islands.
    for (let y = Math.max(0, Math.floor(horizon - 2 * unit)); y < h; y += 6) {
      const z = worldZ((y - cy) / (unit * depth))
      let start = -1
      for (let x = 0; x < w + 8; x += 8) {
        const wet = x < w && valleyFloor(worldX((x - cx) / unit), z) < seaLevel
        if (wet && start < 0) start = x
        if (!wet && start >= 0) {
          g.fillStyle = '#279ba8'
          g.fillRect(start, y, x - start, 6)
          start = -1
        }
      }
    }
    const sites = pad.crewPad ? [] : terraSites(f)
    if (port)
      for (const p of sites)
        line(
          cx + unit * port.x,
          cy + unit * depth * port.z,
          cx + unit * p.x,
          cy + unit * depth * p.z,
          unit * 1.4,
          '#bca270',
        )
    g.restore()
    const tx = Math.floor(worldX(walk.x) / 7),
      tz = Math.floor(worldZ(walk.z) / 9)
    for (let i = tx - 9; i <= tx + 9; i++)
      for (let j = tz - 16; j <= tz + 16; j++) {
        const seed = Math.sin(i * 117 + j * 359)
        const x = (i * 7 + 3 * seed - origin.x) * origin.stretch,
          z = j * 9 + seed * 4 - origin.z
        if (pad.crewPad && Math.abs(z) < 15) continue
        if (seed < 0 || cy + z * depth * unit < horizon || valleyFloor(worldX(x), worldZ(z)) < seaLevel + 0.7)
          continue
        if (
          port &&
          (Math.hypot(x - port.x, z - port.z) < 15 ||
            (Math.abs(x - port.x) < 11 && z > port.z && z < port.z + 34))
        )
          continue
        local(x, z, () => {
          ellipse(0, 0, 1.2, 0.32, '#32472842')
          if (seed < 0.75) return
          line(0, 0, 0, -2, 0.22, '#56472c')
          for (let n = 0; n < 3; n++) {
            g.fillStyle = ['#194432', '#295943', '#387057'][n]
            g.beginPath()
            g.moveTo(-1 + n * 0.2, -0.5 - n)
            g.lineTo(1 - n * 0.2, -0.5 - n)
            g.lineTo(0, -2.7 - n)
            g.fill()
          }
        })
      }
    for (const p of sites)
      if (
        cy + p.z * depth * unit >= horizon &&
        Math.abs(p.x - walk.x) < w / unit &&
        Math.abs(p.z - walk.z) < h / (unit * depth)
      )
        local(p.x, p.z, () => {
          area(p.id, p.x, p.z, 1.6, 1.6, 3.9)
          ellipse(0, 0, 1.6, 0.6, '#2c443a68')
          if (p.kind === 'relay') {
            line(0, 0, 0, -3, 0.22, ink)
            ellipse(0, -3, 0.95, 0.42, white)
          } else {
            ellipse(
              0,
              -0.5,
              1,
              0.7,
              p.kind === 'grove' ? '#386437' : p.id === 'quartz' ? '#dfdaee' : '#435461',
            )
          }
          ellipse(0, -3.6, 0.22, 0.22, f?.findings?.includes(p.id) ? '#75efc4' : '#f79239')
        })
    if (pad.crewPad) {
      const own = pads[pad.crewPad - 1]
      const east = f ? origin.x : own.x
      for (const deck of pads) {
        const left = cx + (deck.x - east) * origin.stretch * unit
        if (left < -11 * unit || left > w + 40 * unit) continue
        drawApron(paint, g, left, cy + (own.y - deck.y - origin.z * depth) * unit, unit, deck.id !== 1)
      }
    } else if (port) drawApron(paint, g, cx + port.x * unit, cy + port.z * unit * depth, unit)
  } else if (f && !terra) {
    const point = groundPoint(f)
    for (const { x, z, r } of surfaceRocks(f.b, point.lon, point.lat)) {
      const left = cx + x * localScale * unit,
        top = cy + z * localScale * unit * depth
      if (left < -unit || left > w + unit || top < h * 0.54 || top > h + unit) continue
      const size = r * unit
      ellipse(left, top, 1.6 * size, 0.35 * size, '#16132654')
      ellipse(left, top - size * 0.38, 1.4 * size, size * 0.68, f.b.colors[0])
    }
    if (Math.abs(point.z) < 30 && Math.abs(point.x) < 100)
      drawPlatform(g, cx - point.x * unit, cy - point.z * unit * depth, 11 * unit)
  }
  if (!f || pad?.launch) return
  if (f.survey && !f.samples.includes(f.survey.site)) {
    area('sample', f.survey.x, f.survey.z, 1.58, 1.58, 1.68)
    local(f.survey.x, f.survey.z, () => {
      ellipse(0, 0, 1.58, 0.68, '#70ffcd28')
      g.strokeStyle = '#70ffcd'
      g.lineWidth = 0.08
      g.stroke()
      ellipse(0, -0.18, 0.78, 0.38, '#514243')
      ellipse(-0.15, -0.35, 0.57, 0.28, '#bc9373')
      g.translate(0, -1.28 + 0.13 * Math.sin(f.t * 3))
      g.rotate(Math.PI / 4)
      g.fillStyle = '#70ffcd'
      g.fillRect(-0.18, -0.18, 0.36, 0.36)
    })
  }
  if (!terra && f.eva && walk.z < 0) local(walk.x, walk.z, crew)
  area('home', 0, 0, 1.8, 1.8, padVehicle(f) ? required(pad?.height) : 5)
  if (!f.fieldTrip) local(0, 0, lander)
  else if (padVehicle(f)) required(pad?.vehicle)(cx, cy, unit)
  else
    local(0, 0, () => {
      line(0, 0, 0, -3, 0.09, ink)
      line(0, -2.6, 1.2, -2.6, 0.78, stripe)
    })
  if (f.eva && (terra || walk.z >= 0))
    local(walk.x, walk.z, () => {
      if (ride?.height) {
        const dx = liftX - ride.x
        line(dx, 0, dx, -ride.height, 0.42, '#65768b')
        g.translate(0, -ride.height)
        if (ride.step < 1) line(0.8 - ride.x, 0, dx, 0, 0.14, ink)
        line(dx - 0.65, 0, dx + 0.65, 0, 0.18, paint.dark)
      }
      crew()
    })
  return (x: number, y: number) =>
    targets.find((p) => x >= p.x - p.left && x <= p.x + p.right && y >= p.z - p.top && y <= p.z + 0.4 * unit)
      ?.id
}

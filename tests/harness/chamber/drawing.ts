import { feet, point, stroke } from '../../../src/flight/landing.ts'
import type { Section } from './sections.ts'
import type { World } from './model.ts'

// Draw in metres with the nose pointing up. The tank cutaway follows its
// own loaded mass even after a separation has changed the parent assembly.
function section(g: CanvasRenderingContext2D, p: Section, accent: string) {
  const h = p.size,
    w = p.part.diameter / 2
  g.save()
  g.translate(0, -p.h)
  const skin = g.createLinearGradient(-w, 0, w, 0)
  for (const [stop, color] of [
    [0, '#71879b'],
    [0.26, '#fcfdfc'],
    [0.62, '#c6d4df'],
    [1, '#536475'],
  ] as const)
    skin.addColorStop(stop, color)
  g.fillStyle = skin
  g.lineWidth = 0.035
  g.strokeStyle = '#172738'
  function path(vertices: number[][]) {
    g.beginPath()
    for (const [x, y] of vertices) g.lineTo(x, y)
    g.closePath()
    g.fill()
    g.stroke()
  }
  if (p.part.slot === 'engine') {
    g.fillRect(-0.85, -h / 2, 1.7, 0.24)
    g.fillStyle = '#c19657'
    g.fillRect(-0.4, -h / 2 + 0.22, 0.8, 0.36)
    g.fillStyle = skin
    path([
      [-0.34, -0.15],
      [0.34, -0.15],
      [0.69, h / 2],
      [-0.69, h / 2],
    ])
    g.fillStyle = '#405061'
    for (let i = 0; i < 4; i++) g.fillRect(-0.39 - i * 0.08, 0.02 + i * 0.16, 0.78 + i * 0.16, 0.055)
  } else if (p.part.slot === 'pod') {
    path([
      [-w, h / 2],
      [-0.94, h * 0.15],
      [-0.38, -h * 0.41],
      [-0.25, -h / 2],
      [0.25, -h / 2],
      [0.38, -h * 0.41],
      [0.94, h * 0.15],
      [w, h / 2],
    ])
    g.fillStyle = accent
    g.fillRect(-0.93, 0.16 * h, 1.86, 0.24)
    g.fillStyle = '#122738'
    path([
      [-0.56, -0.2],
      [-0.42, -0.65],
      [0.42, -0.65],
      [0.56, -0.2],
    ])
    g.fillStyle = '#678ba5'
    g.fillRect(-0.36, -0.59, 0.68, 0.09)
  } else {
    g.fillRect(-w, -h / 2, 2 * w, h)
    g.fillStyle = '#162938'
    g.beginPath()
    g.roundRect(-0.8, -h / 2 + 0.42, 1.6, h - 0.84, 0.48)
    g.fill()
    g.save()
    g.clip()
    const fill = (p.mass - p.part.dry) / p.part.fuel
    g.fillStyle = accent
    g.fillRect(-0.8, h / 2 - 0.42 - (h - 0.84) * fill, 1.6, (h - 0.84) * fill)
    g.fillStyle = '#ffffff85'
    for (let i = 1; i < 10; i++)
      g.fillRect(-0.8, -h / 2 + 0.42 + ((h - 0.84) * i) / 10, i === 5 ? 0.4 : 0.18, 0.04)
    g.restore()
    g.fillStyle = accent
    g.fillRect(-w, -h / 2 + 0.1, 2 * w, 0.14)
  }
  g.fillStyle = '#415568'
  g.fillRect(-w, h / 2 - 0.1, 2 * w, 0.1)
  // Leave the exposed ring on the actual fragment as it spins away.
  // Matching tooth profiles on opposite faces identify the torn interface.
  function torn(end: number) {
    g.save()
    g.translate(0, (end * h) / 2)
    g.scale(p.part.slot === 'engine' ? 0.85 : w, 1)
    g.fillStyle = '#271f28'
    g.strokeStyle = '#ff8669'
    g.lineWidth = 0.065
    g.beginPath()
    g.moveTo(-1, -end * 0.2)
    for (const [i, y] of [0.07, -0.08, 0.15, -0.04, 0.02, -0.14, 0.08, -0.03, 0.09].entries())
      g.lineTo(i / 4 - 1, y)
    g.lineTo(1, -end * 0.2)
    g.fill()
    g.stroke()
    g.restore()
  }
  if (p.tornBase) torn(1)
  if (p.tornTop) torn(-1)
  g.restore()
}

export function vehicles(
  g: CanvasRenderingContext2D,
  w: World,
  X: (x: number) => number,
  Y: (y: number) => number,
  scale: number,
) {
  for (const b of w.bodies) {
    const color = b.label.startsWith('A') ? '#ff9752' : '#5cd2ff'
    const x = X(b.x),
      y = Y(b.y)
    g.save()
    g.translate(x, y)
    g.rotate(-b.angle)
    g.scale(scale, scale)
    for (const p of b.pieces) section(g, p, color)
    g.restore()
    if (w.gear) {
      for (const foot of feet(b, w.stance)) {
        const depth = Math.min(stroke, Math.max(0, -foot.x * w.nx - foot.y * w.ny))
        const fx = X(foot.x + depth * w.nx),
          fy = Y(foot.y + depth * w.ny)
        const side = foot.side === 'Left' ? -1 : 1
        for (const h of [1, 2.25]) {
          const root = point(b, side * 0.88, h - w.stance.height)
          g.strokeStyle = h === 1 ? '#88a5be' : '#f4f5f3'
          g.lineWidth = Math.max(2, 0.11 * scale)
          g.beginPath()
          g.moveTo(X(root.x), Y(root.y))
          g.lineTo(fx, fy)
          g.stroke()
          if (h > 1) {
            g.strokeStyle = color
            g.lineWidth = Math.max(3, 0.19 * scale)
            g.beginPath()
            g.moveTo((X(root.x) + fx) / 2, (Y(root.y) + fy) / 2)
            g.lineTo(fx, fy)
            g.stroke()
          }
        }
        g.save()
        g.translate(fx, fy)
        g.rotate((-w.t.slope * Math.PI) / 180)
        g.fillStyle = '#a1b8cc'
        g.fillRect(-0.38 * scale, -0.12 * scale, 0.76 * scale, 0.12 * scale)
        g.restore()
      }
    }
    g.fillStyle = '#081622'
    g.strokeStyle = '#fff'
    g.lineWidth = 1.6
    g.beginPath()
    g.arc(x, y, 6, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    g.beginPath()
    g.moveTo(x - 9, y)
    g.lineTo(x + 9, y)
    g.moveTo(x, y - 9)
    g.lineTo(x, y + 9)
    g.stroke()
    const length = Math.hypot(b.vx, b.vy)
    if (length > 0.1) {
      g.save()
      g.translate(x, y)
      g.rotate(-Math.atan2(b.vy, b.vx))
      const end = Math.min(95, 18 + length * 6)
      g.strokeStyle = color
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(10, 0)
      g.lineTo(end, 0)
      g.lineTo(end - 6, -4)
      g.moveTo(end, 0)
      g.lineTo(end - 6, 4)
      g.stroke()
      g.restore()
    }
  }
}

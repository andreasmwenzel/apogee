import { terraSites } from '../world/terra.js'
// Orthographic field view for canvas-only devices. Coordinates match the EVA radar.
export function drawField(g, f, w, h) {
  const terra = f.b.id === 2
  const unit = terra ? Math.min(26, w / 22, h / 24) : Math.min(w / 25, h / 19)
  const walk = terra && f.eva ? f.walk : { x: 0, z: 0 }
  const cx = w / 2 - walk.x * unit,
    cy = h * 0.67 - walk.z * unit * 0.31
  function ellipse(x, y, rx, ry, color) {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fill()
  }
  function line(x, y, a, b, width, color) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(a, b)
    g.lineWidth = width
    g.strokeStyle = color
    g.stroke()
  }
  function local(x, z, paint) {
    g.save()
    g.translate(cx + x * unit, cy + z * unit * 0.31)
    g.scale(unit, unit)
    g.lineCap = 'round'
    paint()
    g.restore()
  }
  const ink = '#182337',
    white = '#f3f5fa',
    orange = '#f79239'
  function crew() {
    const step = Math.sin(f.walk.pace) * 0.15
    ellipse(-0.21, 0, 0.64, 0.16, '#11162480')
    for (const side of [-1, 1]) {
      line(side * 0.15, -0.68, side * (0.14 + step), -0.08, 0.23, white)
      line(side * (0.14 + step), -0.11, side * (0.14 + step), -0.06, 0.25, ink)
      line(side * 0.32, -1.1, side * (0.39 - step * 0.5), -0.6, 0.17, white)
      line(side * 0.32, -1.07, side * 0.33, -1, 0.18, orange)
    }
    g.fillStyle = white
    g.fillRect(-0.265, -1.28, 0.53, 0.71)
    g.fillStyle = ink
    g.fillRect(-0.18, -1.07, 0.36, 0.22)
    ellipse(0, -1.52, 0.38, 0.39, white)
    ellipse(0, -1.49, 0.34, 0.245, '#71351e')
    ellipse(0, -1.55, 0.32, 0.17, '#df8a31')
    ellipse(-0.08, -1.63, 0.16, 0.04, '#fff2bb')
  }
  function lander() {
    ellipse(-1, 0, 3, 0.4, '#0b172970')
    for (const side of [-1, 1]) {
      line(side * 0.74, -1.9, side * 1.75, -0.1, 0.16, ink)
      line(side * 0.74, -1.9, side * 1.27, -0.95, 0.2, orange)
      line(side * 1.5, -0.1, side * 2, -0.1, 0.16, ink)
    }
    for (let i = 0; i < 6; i++) ellipse(0, -0.32 - i * 0.08, 0.52 - i * 0.035, 0.12, ink)
    const hull = g.createLinearGradient(-1, 0, 1, 0)
    hull.addColorStop(0, white)
    hull.addColorStop(0.5, '#c7d4e3')
    hull.addColorStop(1, '#576682')
    g.fillStyle = hull
    g.beginPath()
    g.moveTo(-0.93, -0.76)
    g.lineTo(-0.93, -3.4)
    g.lineTo(-0.39, -4.8)
    g.lineTo(0.39, -4.8)
    g.lineTo(0.93, -3.4)
    g.lineTo(0.93, -0.76)
    g.fill()
    for (const y of [-0.8, -2.75, -3.4]) line(-0.9, y, 0.9, y, 0.13, ink)
    line(-0.49, -3.86, 0.49, -3.86, 0.26, ink)
    line(-0.83, -2.47, 0.83, -2.47, 0.11, orange)
    g.fillStyle = ink
    g.fillRect(-0.26, -1.8, 0.52, 0.88)
  }
  if (terra) {
    const sky = g.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#678953')
    sky.addColorStop(1, '#abb961')
    g.fillStyle = sky
    g.fillRect(0, 0, w, h)
    for (const p of terraSites(f))
      line(cx, cy, cx + unit * p.x, cy + unit * 0.31 * p.z, unit * 1.4, '#bca270')
    for (let i = Math.floor(walk.x / 7) - 9; i <= walk.x / 7 + 9; i++)
      for (let j = Math.floor(walk.z / 9) - 16; j <= walk.z / 9 + 16; j++) {
        const seed = Math.sin(i * 117 + j * 359)
        const x = i * 7 + 3 * seed,
          z = j * 9 + seed * 4
        if (seed < 0 || Math.hypot(x, z) < 6) continue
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
    for (const p of terraSites(f))
      local(p.x, p.z, () => {
        ellipse(0, 0, 1.6, 0.6, '#2c443a68')
        if (p.kind === 'relay') {
          line(0, 0, 0, -3, 0.22, ink)
          ellipse(0, -3, 0.95, 0.42, white)
        } else {
          ellipse(0, -0.5, 1, 0.7, p.kind === 'grove' ? '#386437' : p.id === 'quartz' ? '#dfdaee' : '#435461')
        }
        ellipse(0, -3.6, 0.22, 0.22, f.findings?.includes(p.id) ? '#75efc4' : orange)
      })
  }
  if (f.survey && !f.samples.includes(f.survey.site)) {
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
  if (f.eva && f.walk.z < 0) local(f.walk.x, f.walk.z, crew)
  if (!f.fieldTrip) local(0, 0, lander)
  else
    local(0, 0, () => {
      line(0, 0, 0, -3, 0.12, ink)
      g.fillStyle = orange
      g.fillRect(0, -3, 1.44, 0.85)
    })
  if (f.eva && f.walk.z >= 0) local(f.walk.x, f.walk.z, crew)
}

// Orthographic field view for canvas-only devices. Coordinates match the EVA radar.
export function drawField(g, f, w, h) {
  const unit = Math.min(w / 25, h / 19)
  const cx = w / 2,
    cy = h * 0.67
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
  local(0, 0, lander)
  if (f.eva && f.walk.z >= 0) local(f.walk.x, f.walk.z, crew)
}

// The map draws constant-size navigation symbols over physical orbits.
// Keep the selected object visible even during an occultation.
const colors = {
  ship: '#8ddcff',
  station: '#78f4d1',
  probe: '#adbaff',
  relay: '#7be3e2',
  asteroid: '#efbc90',
}
function glyph(g, kind) {
  g.beginPath()
  if (kind === 'station') {
    g.rect(-3, -4, 6, 8)
    for (const x of [-8, 5]) g.rect(x, -3, 3, 6)
  } else if (kind === 'ship') {
    g.moveTo(0, -7)
    g.lineTo(5, 5)
    g.lineTo(0, 3)
    g.lineTo(-5, 5)
    g.closePath()
  } else if (kind === 'asteroid') {
    g.moveTo(-5, -2)
    g.lineTo(0, -6)
    g.lineTo(5, -3)
    g.lineTo(4, 4)
    g.lineTo(-3, 5)
    g.closePath()
  } else {
    g.arc(0, 0, 3, 0, Math.PI * 2)
    if (kind === 'relay') {
      for (const a of [0, Math.PI]) {
        g.moveTo(Math.cos(a - 0.72) * 7, Math.sin(a - 0.72) * 7)
        g.arc(0, 0, 7, a - 0.72, a + 0.72)
      }
    } else {
      g.moveTo(-5, 5)
      g.lineTo(5, -5)
    }
  }
  g.stroke()
}
export function drawTraffic(g, traffic, behind, label, nodes, s) {
  const visible = []
  for (const p of traffic.sort((a, b) => Number(b.selected) - Number(a.selected) || a.depth - b.depth)) {
    const hidden = behind(p)
    if (
      !p.selected &&
      (hidden ||
        visible.some((a) => Math.hypot(a.x - p.x, a.y - p.y) < 18) ||
        nodes.some((n) => !n.hidden && n.r < 12 && Math.hypot(n.x - p.x, n.y - p.y) < 16))
    )
      continue
    const color = colors[p.kind]
    g.save()
    g.translate(p.x, p.y)
    if (hidden) g.globalAlpha = 0.7
    g.fillStyle = '#051320e6'
    g.beginPath()
    g.arc(0, 0, 9, 0, Math.PI * 2)
    g.fill()
    g.lineWidth = 1.5
    g.strokeStyle = color
    if (p.selected) {
      g.beginPath()
      g.arc(0, 0, 12, 0, Math.PI * 2)
      g.stroke()
    }
    glyph(g, p.kind)
    g.restore()
    if (
      p.selected ||
      (!s.editingNode && (p.kind === 'station' || p.kind === 'ship' || p.kind === 'asteroid' || p.solar))
    )
      p.tag = label(p.x, p.y - 15, p.name, color)
    visible.push(p)
  }
  return visible
}

import type { MapState } from './sandbox.ts'
import type { Projection, Label, BodyMarker, TrafficMarker, ShipMarker, MapContext } from './types.ts'
// The map draws constant-size navigation symbols over physical orbits.
// Keep the selected object visible even during an occultation.
const colors = {
  debris: '#ff9560',
  ship: '#8ddcff',
  owned: '#ffbf73',
  pilot: '#69ffb2',
  station: '#78f4d1',
  probe: '#adbaff',
  relay: '#7be3e2',
  asteroid: '#efbc90',
}
function glyph(g: MapContext, kind: TrafficMarker['kind']) {
  g.beginPath()
  if (kind === 'debris') g.rect(-3, -3, 6, 6)
  else if (kind === 'station') {
    g.rect(-3, -4, 6, 8)
    for (const x of [-8, 5]) g.rect(x, -3, 3, 6)
  } else if (kind === 'owned' || kind === 'ship' || kind === 'pilot') {
    g.moveTo(0, -7)
    g.lineTo(5, 5)
    g.lineTo(0, 3)
    g.lineTo(-5, 5)
    g.closePath()
    if (kind === 'pilot') {
      g.fillStyle = g.strokeStyle
      g.fill()
    }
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
export function drawTraffic(
  g: MapContext,
  traffic: TrafficMarker[],
  behind: (v: Projection) => boolean,
  label: (x: number, y: number, name: string, color: string) => Label | undefined,
  nodes: BodyMarker[],
  s: MapState,
) {
  const visible: ShipMarker[] = []
  const rank = (p: TrafficMarker) =>
    p.selected ? 2 : p.kind === 'debris' ? -1 : p.kind === 'pilot' || p.kind === 'owned' ? 1 : 0
  for (const p of traffic.sort((a, b) => rank(b) - rank(a) || a.depth - b.depth)) {
    const hidden = behind(p)
    if (p.kind === 'debris' && !p.selected) {
      if (!hidden) {
        g.fillStyle = colors.debris
        g.fillRect(p.x - 2, p.y - 2, 4, 4)
        visible.push(p)
      }
      continue
    }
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
    if (p.kind === 'pilot') {
      g.shadowColor = color
      g.shadowBlur = 7
    }
    if (p.selected) {
      g.beginPath()
      g.arc(0, 0, 12, 0, Math.PI * 2)
      g.stroke()
    }
    glyph(g, p.kind)
    g.restore()
    const named = p.solar || ['owned', 'pilot', 'station', 'ship', 'asteroid'].includes(p.kind)
    if (p.selected || (!s.editingNode && named))
      p.tag = label(p.x, p.y - (p.kind === 'pilot' || p.kind === 'owned' ? 19 : 15), p.name, color)
    visible.push(p)
  }
  return visible
}

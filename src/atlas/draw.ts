import type { View } from './camera.ts'
import type { Outcome, Path, Track } from './model.ts'
import { clamp, tau } from '../flight/orbital-math.ts'
import { planet, space } from '../render/worlds.ts'
import { projector } from './camera.ts'
import { distance } from './format.ts'
import { bodies, line, locate, separation, trace } from './model.ts'

export const colors: Record<Outcome, string> = {
  success: '#5fe3b4',
  active: '#ffc65c',
  lost: '#ff7f78',
  ended: '#a3b4cf',
}
export interface Hit {
  kind: 'body' | 'flight'
  id: string
  x: number
  y: number
  r: number
}
export interface Scene {
  view: View
  t: number
  tracks: Track[]
  selected?: Track
  hover?: string
}

const paths = new WeakMap<Track, { focus: number; path: Path }>()
export function pathOf(track: Track, focus: number) {
  let entry = paths.get(track)
  if (entry?.focus !== focus) {
    entry = { focus, path: trace(track, focus) }
    paths.set(track, entry)
  }
  return entry.path
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 2

let backdrop: HTMLCanvasElement | null = null
function sky(g: CanvasRenderingContext2D, w: number, h: number) {
  if (!backdrop || backdrop.width !== Math.ceil(w) || backdrop.height !== Math.ceil(h)) {
    backdrop = document.createElement('canvas')
    backdrop.width = Math.ceil(w)
    backdrop.height = Math.ceil(h)
    const sky = backdrop.getContext('2d')
    if (sky) space(sky, w, h)
  }
  g.drawImage(backdrop, 0, 0)
}

interface Layer {
  g: CanvasRenderingContext2D
  key: string
  view: View
  drawn: Set<Track>
  // Milliseconds spent on the last full redraw.
  cost: number
}
let cache: Layer | undefined
let lastView = ''

// A stale picture needs another frame, even if nothing else changes.
export function draw(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: Scene,
): { hits: Hit[]; stale: boolean } {
  const { view, t, tracks, selected, hover } = scene
  const project = projector(view, w, h)
  const scale = Math.min(w, h) / 2 / view.span
  const reach = Math.hypot(w, h) / 2
  const hits: Hit[] = []
  const placed: { x: number; y: number; width: number }[] = []
  g.globalAlpha = 1
  g.setLineDash([])
  sky(g, w, h)

  function label(text: string, x: number, y: number, color: string, must = false) {
    if (x < -20 || x > w + 20 || y < -20 || y > h + 20) return
    g.font = '600 13px "Inter Tight Variable", sans-serif'
    const width = g.measureText(text).width
    const middle = clamp(x, width / 2 + 8, w - width / 2 - 8)
    const row = [0, 18, -18, 36].find(
      (dy) =>
        !placed.some(
          (p) => Math.abs(p.y - y - dy) < 17 && Math.abs(p.x - middle) < (p.width + width) / 2 + 8,
        ),
    )
    if (row == null && !must) return
    const at = y + (row ?? 0)
    placed.push({ x: middle, y: at, width })
    g.textAlign = 'center'
    g.lineJoin = 'round'
    g.strokeStyle = '#050b18d9'
    g.lineWidth = 4
    g.strokeText(text, middle, at)
    g.fillStyle = color
    g.fillText(text, middle, at)
  }

  const worlds = bodies.map((b) => {
    const at = separation(b.id, view.focus, t)
    return { b, at, ...project(at.x, at.y, 0), r: b.R * scale }
  })

  g.lineWidth = 1
  for (const { b } of worlds) {
    if (b.parent == null) continue
    const size = b.D * scale
    if (size < 14) continue
    const parent = worlds[b.parent].at
    // Put more points near the middle of the map, where a close view sees only a sliver of the orbit.
    const angle = Math.atan2(view.x - parent.x, view.y - parent.y)
    const finest = Math.min(0.1, 8 / size)
    const steps = 160,
      grow = (Math.PI / finest) ** (1 / (steps - 1))
    g.beginPath()
    for (let i = -steps; i <= steps; i++) {
      const a = angle + Math.sign(i) * (i ? finest * grow ** (Math.abs(i) - 1) : 0)
      const p = project(parent.x + Math.sin(a) * b.D, parent.y + Math.cos(a) * b.D, 0)
      if (i === -steps) g.moveTo(p.x, p.y)
      else g.lineTo(p.x, p.y)
    }
    g.strokeStyle = b.parent ? '#a9c7ef2b' : '#a9c7ef3d'
    g.stroke()
  }

  for (const { b, x, y, r } of worlds.toSorted((a, b) => a.depth - b.depth)) {
    if (Math.hypot(x - w / 2, y - h / 2) > reach + r * 1.3 + 20) continue
    const parent = b.parent == null ? null : worlds[b.parent]
    // Hide moons until they separate from their planet.
    if (parent?.b.id && b.D * scale < 16) continue
    const size = Math.max(r, b.id ? (b.parent ? 2.5 : 4) : 7)
    if (r > 900) ground(g, w, h, x, y, r, b.colors, b.H * scale)
    else planet(g, b, x, y, size)
    if (r < reach) hits.push({ kind: 'body', id: String(b.id), x, y, r: Math.max(size, 14) })
  }

  const solid = worlds.filter((world) => world.r > 6)
  const behind = (p: { x: number; y: number; depth: number }) =>
    solid.some((s) => p.depth < s.depth - 0.5 && Math.hypot(p.x - s.x, p.y - s.y) < s.r - 0.5)

  function stroke(g: CanvasRenderingContext2D, track: Track, after: boolean) {
    const { points, lines, center, radius } = pathOf(track, view.focus)
    const middle = project(center.x, center.y, center.z)
    if (Math.hypot(middle.x - w / 2, middle.y - h / 2) > reach + radius * scale) return
    const recorded = new Path2D(),
      estimated = new Path2D()
    let previous: ReturnType<typeof project> | null = null,
      hidden = false,
      pen = 0
    // Extend the current stroke where possible. Separate segments are much slower to draw.
    function extend(p: ReturnType<typeof project>, style: number) {
      const covered = behind(p)
      if (previous && style && !covered && !hidden) {
        const path = style === line.gap ? estimated : recorded
        if (pen !== style) path.moveTo(previous.x, previous.y)
        path.lineTo(p.x, p.y)
        pen = style
      } else pen = 0
      previous = p
      hidden = covered
    }
    for (let i = 0; i < lines.length; i++) {
      const o = i * 4
      if (!after && points[o] > t) {
        // Finish the past half exactly at the ship, between stored points.
        const place = locate(track, t)
        if (place) {
          const d = separation(place.body, view.focus, t)
          extend(project(place.x + d.x, place.y + d.y, place.z + d.z), lines[i])
        }
        break
      }
      if (after && points[o + 4] < t) continue
      const p = project(points[o + 1], points[o + 2], points[o + 3])
      // Subpixel points add work without changing the line.
      if (previous && i + 1 < lines.length && lines[i] && near(p, previous)) continue
      extend(p, lines[i])
    }
    g.setLineDash(after ? [2, 6] : [])
    g.stroke(recorded)
    if (lines.includes(line.gap)) {
      g.setLineDash([3, 7])
      g.globalAlpha *= 0.65
      g.stroke(estimated)
    }
    g.setLineDash([])
  }

  g.lineJoin = 'round'
  const launched = tracks.filter((track) => track !== selected && track.start <= t)
  function trail(g: CanvasRenderingContext2D, track: Track, emphasized = false) {
    const aloft = t < track.end
    g.strokeStyle = colors[track.outcome]
    g.globalAlpha = (aloft || emphasized ? 0.85 : 0.42) * (selected ? 0.4 : 1)
    g.lineWidth = aloft || emphasized ? 1.8 : 1.1
    stroke(g, track, false)
  }
  // Finished paths stand still in the focused frame, so keep their pixels until the view changes.
  const finished = launched.filter((track) => t >= track.end)
  const moment = JSON.stringify(view),
    moving = moment !== lastView
  lastView = moment
  const layerG = cache?.g ?? document.createElement('canvas').getContext('2d')
  let stale = false
  if (layerG) {
    const { width, height } = g.canvas
    const wanted = new Set(finished)
    const key = JSON.stringify([view.focus, view.yaw, view.tilt, width, height, selected?.flight.id])
    const same = cache?.key === key && [...cache.drawn].every((track) => wanted.has(track))
    const zoom = cache ? cache.view.span / view.span : 1
    const was = cache ? project(cache.view.x, cache.view.y, cache.view.z) : { x: 0, y: 0 }
    const exact = same && JSON.stringify(cache?.view) === moment
    // A crowded map can take longer than a frame to redraw. Stretch the last picture while the view moves.
    const stretch =
      same &&
      !exact &&
      moving &&
      (cache?.cost ?? 0) > 8 &&
      zoom > 0.4 &&
      zoom < 2.5 &&
      Math.hypot(was.x - w / 2, was.y - h / 2) < reach
    if (!exact && !stretch) {
      // Changing the size also clears the canvas and its drawing state.
      layerG.canvas.width = width
      layerG.canvas.height = height
      layerG.setTransform(g.getTransform())
      layerG.lineJoin = 'round'
      cache = { g: layerG, key, view: { ...view }, drawn: new Set(), cost: 0 }
    }
    if (cache && !stretch) {
      const from = performance.now(),
        full = !cache.drawn.size
      for (const track of finished) if (!cache.drawn.has(track)) trail(layerG, track)
      cache.drawn = wanted
      if (full) cache.cost = performance.now() - from
    }
    stale = stretch
    g.globalAlpha = 1
    if (stretch)
      g.drawImage(layerG.canvas, was.x - (w * zoom) / 2, was.y - (h * zoom) / 2, w * zoom, h * zoom)
    else g.drawImage(layerG.canvas, 0, 0, w, h)
  }
  for (const track of launched) {
    const hovered = track.flight.id === hover
    if (t < track.end || !layerG || hovered) trail(g, track, hovered)
  }
  if (selected) {
    g.strokeStyle = colors[selected.outcome]
    g.lineWidth = 1.6
    g.globalAlpha = 0.65
    if (t < selected.end) stroke(g, selected, true)
    g.lineWidth = 2.6
    g.globalAlpha = 1
    stroke(g, selected, false)
  }
  g.globalAlpha = 1

  const parked = new Map<number, number>()
  const aloft = launched.filter((track) => t < track.end).length
  const drawn = [...launched, ...(selected ? [selected] : [])]
  for (const track of drawn) {
    const place = locate(track, t)
    if (!place) continue
    const world = worlds[place.body],
      d = world.at
    const p = project(place.x + d.x, place.y + d.y, place.z + d.z)
    const chosen = track === selected,
      flying = t < track.end
    // At system scale, gather ships beside a planet into one count.
    const anchor = world.b.parent && world.b.D * scale < 16 ? worlds[world.b.parent] : world
    if (!chosen && anchor.b.id && anchor.r < 8 && Math.hypot(p.x - anchor.x, p.y - anchor.y) < 14) {
      parked.set(anchor.b.id, (parked.get(anchor.b.id) ?? 0) + 1)
      continue
    }
    if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue
    const named = chosen || track.flight.id === hover
    g.globalAlpha = (behind(p) ? 0.3 : 1) * (selected && !named ? 0.55 : 1)
    marker(g, p.x, p.y, track.outcome, flying, named)
    g.globalAlpha = 1
    hits.push({ kind: 'flight', id: track.flight.id, x: p.x, y: p.y, r: 13 })
    if (named || (flying && aloft <= 8 && !selected))
      label(track.flight.name, p.x, p.y - 15, named ? '#ffffff' : '#dce8fa', named)
  }

  for (const { b, x, y, r } of worlds) {
    const hit = hits.find((hit) => hit.kind === 'body' && hit.id === String(b.id))
    if (!hit) continue
    const count = parked.get(b.id)
    if (count) {
      g.beginPath()
      g.arc(x, y, 10, 0, tau)
      g.strokeStyle = '#ffc65ccc'
      g.lineWidth = 1.5
      g.stroke()
    }
    label(
      b.name + (count ? ` · ${count} ${count === 1 ? 'flight' : 'flights'}` : ''),
      x,
      y + Math.max(r, 10) + 18,
      b.id === view.focus ? '#ffffff' : '#bfd0e8',
    )
  }
  ruler(g, h, scale)
  return { hits, stale }
}

// Trace only the visible edge at low altitude. Canvas arcs lose precision at this scale.
function ground(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  r: number,
  [dark, bright]: string[],
  air: number,
) {
  const reach = Math.hypot(w, h)
  const toward = Math.atan2(h / 2 - y, w / 2 - x),
    sweep = Math.min(Math.PI, (reach * 2) / r)
  const limb = (radius: number) =>
    Array.from({ length: 97 }, (_, i) => {
      const a = toward + ((i - 48) / 48) * sweep
      return { x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius }
    })
  function fill(radius: number, style: string | CanvasGradient) {
    g.beginPath()
    for (const p of limb(radius)) g.lineTo(p.x, p.y)
    if (sweep < Math.PI) {
      const depth = Math.min(r, reach * 4)
      for (const side of [1, -1]) {
        const a = toward + side * sweep
        g.lineTo(
          x + Math.cos(a) * radius - Math.cos(toward) * depth,
          y + Math.sin(a) * radius - Math.sin(toward) * depth,
        )
      }
    }
    g.closePath()
    g.fillStyle = style
    g.fill()
  }
  // Thin overlapping shells fade into space without visible bands.
  for (let i = 24; air > 1 && i; i--) fill(r + (air * i) / 24, '#7fbcff08')
  const edge = { x: x + Math.cos(toward) * r, y: y + Math.sin(toward) * r }
  const shade = g.createLinearGradient(
    edge.x,
    edge.y,
    edge.x - Math.cos(toward) * reach,
    edge.y - Math.sin(toward) * reach,
  )
  shade.addColorStop(0, dark)
  shade.addColorStop(1, '#0a1428')
  fill(r, shade)
  g.beginPath()
  for (const p of limb(r)) g.lineTo(p.x, p.y)
  g.strokeStyle = bright + 'b0'
  g.lineWidth = 1.5
  g.stroke()
}

function marker(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  outcome: Outcome,
  flying: boolean,
  named: boolean,
) {
  g.lineWidth = 2
  g.strokeStyle = g.fillStyle = colors[outcome]
  g.beginPath()
  if (!flying && outcome === 'lost') {
    g.moveTo(x - 4, y - 4)
    g.lineTo(x + 4, y + 4)
    g.moveTo(x + 4, y - 4)
    g.lineTo(x - 4, y + 4)
    g.stroke()
  } else if (!flying && outcome === 'ended') {
    g.arc(x, y, 3.5, 0, tau)
    g.stroke()
  } else {
    g.arc(x, y, flying ? 4.5 : 3.5, 0, tau)
    g.fill()
    if (flying) {
      g.strokeStyle = '#ffffff'
      g.lineWidth = 1.4
      g.stroke()
    }
  }
  if (!named) return
  g.beginPath()
  g.arc(x, y, 9.5, 0, tau)
  g.strokeStyle = '#ffffffd0'
  g.lineWidth = 1.5
  g.stroke()
}

function ruler(g: CanvasRenderingContext2D, h: number, scale: number) {
  const raw = 110 / scale,
    power = 10 ** Math.floor(Math.log10(raw))
  const length = power * ([5, 2, 1].find((n) => n * power <= raw) ?? 1)
  const x = 18,
    y = h - 18,
    width = length * scale
  g.beginPath()
  g.moveTo(x, y - 5)
  g.lineTo(x, y)
  g.lineTo(x + width, y)
  g.lineTo(x + width, y - 5)
  g.lineWidth = 1.5
  g.strokeStyle = '#c6d8f0a0'
  g.stroke()
  g.font = '12px "Space Mono", monospace'
  g.textAlign = 'left'
  g.fillStyle = '#c6d8f0'
  g.fillText(distance(length), x, y - 10)
}

import type { MapState } from './sandbox.ts'
import type { PerspectiveCamera, Vector3Like } from 'three'
import type {
  Projection,
  Label,
  BodyMarker,
  Orbit,
  TrafficMarker,
  MapContext,
  MapRenderer,
  MapView,
} from './types.ts'
import { drawTraffic } from './traffic-layer.ts'
import { rotate } from '../flight/rotation.ts'
import { orbitGeometry, period, coast, canPlan, sequence, cost } from '../flight/maneuvers.ts'
import { MathUtils, Vector3 } from 'three'
import { measure, noseDirection, tau } from '../flight/sim.ts'
import { mapTime, launchSite } from '../world/ephemeris.ts'
import { space, halo } from '../render/worlds.ts'
import { softwareMap } from './software-map.ts'

// Both the line renderer and pointer picking convert sample indices into angles.
export const orbitSegments = 960

function drawShip(g: MapContext, camera: PerspectiveCamera, center: Vector3, nose: Vector3Like) {
  // Project a direction at the ship, without a second point a fixed distance
  // ahead of it. The sight line is off-axis when the map is panned.
  const axis = new Vector3().copy(nose).transformDirection(camera.matrixWorldInverse)
  const eye = center.applyMatrix4(camera.matrixWorldInverse).normalize().negate()
  const facing = axis.dot(eye)
  const side = Math.sqrt(Math.max(0, 1 - facing * facing))
  const endOn = 1 - MathUtils.smoothstep(side, 0.22, 0.57)
  g.fillStyle = '#ff712f'
  g.strokeStyle = 'white'
  g.lineWidth = 1.3
  g.lineJoin = 'round'
  g.save()
  if (endOn < 1) {
    const x = axis.x * eye.z - axis.z * eye.x
    const y = axis.y * eye.z - axis.z * eye.y
    g.rotate(Math.atan2(x, y))
  }
  // Round the four edges of the arrow into a circle before its screen
  // direction reverses. Each quarter circle uses two tangent handles.
  const length = (0.58 + 0.42 * side) * (1 - endOn)
  const tip = -13 * length - 8 * endOn
  const wing = 9 * length
  const tail = 6 * length + 8 * endOn
  const handle = 8 * 0.552285 * endOn
  g.beginPath()
  g.moveTo(0, tip)
  g.bezierCurveTo(handle, tip, 8, wing - handle, 8, wing)
  g.bezierCurveTo(8, wing + handle, handle, tail, 0, tail)
  g.bezierCurveTo(-handle, tail, -8, wing + handle, -8, wing)
  g.bezierCurveTo(-8, wing - handle, -handle, tip, 0, tip)
  g.closePath()
  g.fill()
  g.stroke()
  g.restore()
  // Keep the dot (toward the viewer) and cross (away) upright.
  if (endOn > 0) {
    g.globalAlpha *= endOn
    g.fillStyle = g.strokeStyle = '#251526'
    g.beginPath()
    if (facing > 0) {
      g.arc(0, 0, 3, 0, tau)
      g.fill()
    } else {
      g.lineWidth = 2.2
      g.moveTo(-3.4, -3.4)
      g.lineTo(3.4, 3.4)
      g.moveTo(3.4, -3.4)
      g.lineTo(-3.4, 3.4)
      g.stroke()
    }
  }
}

// Draw the paths and labels in one projection and return their screen-space hit targets.
export function drawMap(
  g: MapContext,
  s: MapState,
  { rect, frame, points, objects, camera, local, project }: MapView,
  renderMap: MapRenderer = softwareMap,
) {
  const { w, h } = rect,
    small = w < 760
  const scale = rect.radius / frame.span
  const nodes: BodyMarker[] = []
  space(g, w, h, 0, false)
  const f = s.f,
    placed: Label[] = []
  function label(x: number, y: number, name: string, color = '#f0f6ff', rows = [0, 1, -1, 2, -2]) {
    if (x < 0 || x > w || y < 0 || y > h) return
    g.font = '600 ' + (small ? 12 : 14) + 'px "Inter Tight Variable"'
    const width = g.measureText(name).width + 12
    for (const dir of rows) {
      const yy = y + dir * 20
      if (placed.some((p) => Math.abs(p.y - yy) < 18 && Math.abs(p.x - x) < (p.width + width) / 2)) continue
      placed.push({ x, y: yy, width })
      g.textAlign = 'center'
      g.fillStyle = color
      g.shadowColor = '#030917'
      g.shadowBlur = 6
      g.fillText(name, x, yy)
      g.shadowBlur = 0
      return { x: x - width / 2, y: yy - 15, width }
    }
  }
  const orbits: Orbit[] = []
  for (const b of s.bodies.slice(1)) {
    const parent = points[b.parent ?? 0],
      radius = b.D / frame.span
    const center = local(parent.x, parent.y)
    if (radius * rect.radius < 13 || Math.abs(center.length() - radius) > 12) continue
    // At close zoom only a short arc is visible. Generate it in double
    // precision before the GPU sees it to avoid kilometre-scale chords.
    let arc
    if (radius > 16) {
      const mid = Math.atan2(-center.y, -center.x)
      arc = Array.from({ length: 129 }, (_, i) => {
        const angle = mid + ((i - 64) * 12) / (64 * radius)
        return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0).add(center)
      })
    }
    orbits.push({ id: b.id, center, radius, arc, selected: b.id === s.selected })
  }
  const traffic: TrafficMarker[] = []
  for (const o of objects) {
    if (o.id === 'active' || (o.kind !== 'debris' && s.showTraffic === false && o.id !== s.objectId)) continue
    const p = points[o.b.id]
    const v = project(p.x + o.state.x, p.y + o.state.y, o.state.z)
    const selected = o.id === s.objectId
    const radius = Math.hypot(o.state.x, o.state.y, o.state.z) / frame.span
    if (!selected && (radius * v.scale < 13 || local(p.x, p.y).length() > radius + 12)) continue
    const resolved = radius < 16 && radius * rect.radius > 42 && o.b.id !== 0
    if (
      o.vertices.length > 0 &&
      o.mode !== 'surface' &&
      (selected || (!s.editingNode && (o.owned || o.kind === 'pilot' || resolved)))
    ) {
      let path = o.vertices
      if (radius >= 16) {
        // Sample the arc around the vehicle so its orbit still passes
        // through the marker when a single segment would span the screen.
        const curve = orbitGeometry(o.state)
        if (curve)
          path = Array.from({ length: 193 }, (_, i) =>
            curve.point(curve.angle + ((i - 96) * 12) / (96 * radius)),
          )
      }
      orbits.push({
        id: o.id,
        traffic: o.owned ? 'owned' : o.kind,
        selected,
        arc: path.filter((q) => q !== null).map((q) => local(p.x + q.x, p.y + q.y, q.z)),
      })
    }
    if (v.depth > camera.near && v.x >= 0 && v.x < rect.w && v.y >= 0 && v.y < rect.h) {
      if (o.kind === 'pilot') placed.push({ x: v.x, y: v.y, width: 24 })
      traffic.push({
        ...v,
        id: o.id,
        name: o.name,
        kind: o.owned ? 'owned' : o.kind,
        solar: o.b.id === 0,
        selected,
      })
    }
  }
  for (const b of s.bodies) {
    const p = points[b.id],
      v = project(p.x, p.y)
    const radius = b.R / frame.span
    const r = radius * v.scale
    if (v.depth <= camera.near) continue
    const pad = Math.max(14, r * 2)
    if (v.x < -pad || v.x > w + pad || v.y < -pad || v.y > h + pad) continue
    // Distances and radii use one scale. Labels and picking have their
    // own pixel footprint and never change the geometry.
    nodes.push({ ...v, id: b.id, body: b, center: local(p.x, p.y), radius, r })
  }
  nodes.sort((a, b) => a.depth - b.depth)
  const origin = points[f?.b.id ?? 0]
  const shipPoint = (p: Vector3Like) => project(origin.x + p.x, origin.y + p.y, p.z)
  const vehicle = f && shipPoint(f)
  if (vehicle && vehicle.depth > camera.near) placed.push({ x: vehicle.x, y: vehicle.y + 5, width: 26 })
  const behind = (v: Projection) =>
    nodes.some((o) => o.depth < v.depth && Math.hypot(o.x - v.x, o.y - v.y) < o.r)
  let marker = null
  const picks: (Projection | null)[] = []
  const legs = f?.node ? sequence(f) : []
  const last = legs.at(-1)
  const plan = last?.prediction
  const orbitSize = f?.orbit ? (measure(f).ap + f.b.R) * scale : 0
  const interactive = legs.length < 2 && f && canPlan(f) && !f.node?.armed && orbitSize > 25
  const path = f && orbitGeometry(f),
    preview: Vector3[] = [],
    trajectory: (Vector3 | null)[] = []
  if (
    f &&
    path &&
    (path.m.r * scale > 5 || orbitSize > 5 || (plan && (plan.result.ap + f.b.R) * scale > 5))
  ) {
    for (let i = 0; i <= orbitSegments; i++) {
      const p = path.point((i * tau) / orbitSegments)
      trajectory.push(p && local(origin.x + p.x, origin.y + p.y, p.z))
      if (interactive) {
        const q = p && shipPoint(p)
        picks.push(q && q.depth > camera.near && !behind(q) ? q : null)
      }
    }
    // Only show the forward branch, stopping at impact or escape.
    if (plan?.path && last?.cursor.node && cost(last.cursor.node) > 0) {
      const { path: next } = plan
      for (let i = 0; i <= orbitSegments; i++) {
        const a = next.angle + (i * tau) / orbitSegments
        const p = next.point(a)
        if (!p || (f.b.soi && Math.hypot(p.x, p.y, p.z) > f.b.soi)) break
        preview.push(local(origin.x + p.x, origin.y + p.y, p.z))
      }
    }
  }
  for (const node of nodes) if (!node.id || node.body.H) halo(g, node.body, node.x, node.y, node.r)
  renderMap(g, camera, nodes, orbits, trajectory, preview, w, h, mapTime(s), s, points)
  // Keep labels upright and hit targets in the same depth order as the meshes.
  for (const v of nodes) {
    const { body: b, r } = v
    const selected = b.id === s.selected && !s.objectId
    const parent = nodes.find((o) => o.id === b.parent)
    const crowded = parent && Math.hypot(v.x - parent.x, v.y - parent.y) < (b.parent ? 17 : 9)
    if (behind(v) || (crowded && !selected && r < 1.5)) {
      v.hidden = true
      continue
    }
    if (r < 4) {
      // An open reticle marks unresolved positions. No planet-coloured
      // disc is substituted for the actual sphere at this scale.
      const size = b.id ? 4 : 6
      g.save()
      g.translate(v.x, v.y)
      g.lineWidth = 1.35
      g.strokeStyle = !b.id ? '#ffd28a' : selected ? '#ffac73' : b.parent ? '#9ebad2' : '#d8eeff'
      g.shadowBlur = 5
      g.shadowColor = g.strokeStyle
      g.beginPath()
      if (b.id) {
        g.moveTo(0, -size)
        g.lineTo(size, 0)
        g.lineTo(0, size)
        g.lineTo(-size, 0)
        g.closePath()
      } else g.arc(0, 0, size, 0, tau)
      g.stroke()
      g.restore()
    }
    if (s.grid && r > 63 && b.id && (selected || f?.b.id === b.id)) {
      const eye = camera.position.clone().sub(v.center)
      function surface(p: Vector3Like) {
        const n = new Vector3().copy(p).normalize()
        if (n.dot(eye) <= v.radius) return
        n.multiplyScalar(v.radius).add(v.center).project(camera)
        if (Math.abs(n.z) > 1) return
        return { x: ((1 + n.x) * w) / 2, y: ((1 - n.y) * h) / 2 }
      }
      g.save()
      g.shadowColor = '#030a13'
      g.shadowBlur = 3
      if (f?.b.id === b.id && canPlan(f) && !s.editingNode) {
        const orbitalPeriod = period(f)
        let connected = false
        g.setLineDash([5, 4])
        g.strokeStyle = '#ffdc8d'
        g.lineWidth = 2
        g.beginPath()
        // Sample future subpoints then undo only the extra spin since now.
        for (let i = 0; i <= 192; i++) {
          const dt = (i * orbitalPeriod) / 192
          const q = surface(rotate(b, coast(f, dt), -dt))
          if (q) {
            if (connected) g.lineTo(q.x, q.y)
            else g.moveTo(q.x, q.y)
          }
          connected = !!q
        }
        g.stroke()
        g.setLineDash([])
      }
      const port = b.id !== 4 && surface(launchSite(b, mapTime(s)))
      if (port) {
        g.fillStyle = '#fff'
        g.strokeStyle = '#091423'
        g.lineWidth = 1.6
        g.beginPath()
        g.arc(port.x, port.y, 4, 0, tau)
        g.fill()
        g.stroke()
        if (r > 85) label(port.x, port.y + 21, b.id === 2 ? 'Meridian' : 'Launch site')
      }
      g.restore()
    }
    if (selected && r < w * 0.38) {
      g.strokeStyle = '#ff9d61'
      g.lineWidth = 2
      for (let i = 0; i < 4; i++) {
        g.beginPath()
        g.arc(v.x, v.y, r + 6, (i * tau) / 4 + 0.48, (i * tau) / 4 + 1.08)
        g.stroke()
      }
    }
    if (r < Math.min(w, h) * 0.18) {
      v.tag = label(
        v.x,
        b.id ? v.y + r + 21 : v.y - r - 14,
        b.name,
        !b.id ? '#ffe3a4' : selected ? '#ffbc8c' : '#edf6ff',
      )
    }
  }
  // Traffic names start above the icon. Skip the row occupied by the icon
  // itself when the active ship forces a label to move.
  const trafficLabel = (x: number, y: number, name: string, color: string) =>
    label(x, y, name, color, [0, -1, 2, -2])
  const symbols = drawTraffic(g, traffic, behind, trafficLabel, nodes, s)
  if (f && vehicle) {
    if (path && trajectory.length && (!f.orbit || orbitSize > 25)) {
      for (const [a, name] of [
        [0, 'Pe'],
        [Math.PI, 'Ap'],
      ] as const) {
        const p = path.point(a)
        if (!p) continue
        const q = shipPoint(p)
        if (q.depth <= camera.near || behind(q)) continue
        g.fillStyle = '#72ebff'
        g.beginPath()
        g.arc(q.x, q.y, 4, 0, tau)
        g.fill()
        label(q.x + 15, q.y - 8, name, '#80f6ff')
      }
    }
    if (legs.length > 1 && trajectory.length) {
      g.save()
      g.strokeStyle = '#fcbd768f'
      g.setLineDash([3, 4])
      for (let k = 0; k < legs.length - 1; k++) {
        const { at, path } = legs[k].prediction
        const v = shipPoint(at)
        if (v.depth > camera.near) label(v.x, v.y - 12, String(k + 1), '#ffcd6c')
        let connect = false
        g.beginPath()
        for (let j = 0; j <= 480; j++) {
          const point = path?.point((j * tau) / 480)
          if (!point) {
            connect = false
            continue
          }
          const q = shipPoint(point)
          if (q.depth <= camera.near || behind(q)) {
            connect = false
            continue
          }
          if (connect) g.lineTo(q.x, q.y)
          else g.moveTo(q.x, q.y)
          connect = true
        }
        g.stroke()
      }
      g.restore()
    }
    if (plan?.path && preview.length && plan.result.e > 1e-5) {
      for (const [a, name] of [
        [Math.PI, 'Ap'],
        [0, 'Pe'],
      ] as const) {
        const sweep = (a - plan.path.angle + tau) % tau
        if (sweep > ((preview.length - 1) * tau) / orbitSegments) continue
        const p = plan.path.point(a)
        if (!p) continue
        const q = shipPoint(p),
          node = shipPoint(plan.at)
        if (q.depth <= camera.near || behind(q) || Math.hypot(q.x - node.x, q.y - node.y) < 25) continue
        g.fillStyle = '#ffcd6c'
        g.fillRect(q.x - 3, q.y - 3, 6, 6)
        label(q.x - 15, q.y + 17, name, '#ffda83')
      }
    }
    if (plan && trajectory.length && orbitSize > 25) {
      const q = shipPoint(plan.at)
      if (q.depth > camera.near) {
        marker = q
        g.save()
        g.globalAlpha = behind(q) ? 0.52 : 1
        g.translate(q.x, q.y)
        g.rotate(Math.PI / 4)
        g.strokeStyle = '#ffce6f'
        g.fillStyle = '#132139'
        g.lineWidth = 2.5
        g.fillRect(-7, -7, 14, 14)
        g.strokeRect(-7, -7, 14, 14)
        g.fillStyle = '#ffce6f'
        g.fillRect(-3, -3, 6, 6)
        g.restore()
        label(
          q.x,
          q.y - 17,
          legs.length > 1 ? 'Node ' + legs.length : f.node?.armed ? 'Burn' : 'Node',
          '#ffda83',
        )
      }
    }
    const v = vehicle
    if (v.depth > camera.near) {
      const tag = s.objectId === 'active' ? label(v.x, v.y - 19, s.name ?? 'Active vehicle', '#ffc38d') : null
      symbols.unshift({ ...v, id: 'active', tag })
      const center = local(origin.x + f.x, origin.y + f.y, f.z)
      g.save()
      if (behind(v)) g.globalAlpha = 0.42
      g.translate(v.x, v.y)
      if (f.b.R * scale < 20) g.scale(0.56, 0.56)
      drawShip(g, camera, center, noseDirection(f))
      g.restore()
    }
  }
  const value = Math.pow(10, Math.floor(Math.log10(130 / scale))),
    bar = value * scale
  const n = bar < 22 ? 5 : bar < 52 ? 2 : 1
  const x = small ? 14 : w - 155,
    y = h * (small ? 0.54 : 0.94)
  g.strokeStyle = '#adcaea'
  g.fillStyle = '#d7e6ff'
  g.font = '12px "Space Mono"'
  g.textAlign = 'left'
  g.fillText(((value * n) / 1000).toLocaleString('en-US') + ' km', x, y - 7)
  g.beginPath()
  g.moveTo(x, y - 4)
  g.lineTo(x, y)
  g.lineTo(x + bar * n, y)
  g.lineTo(x + bar * n, y - 4)
  g.stroke()
  return { nodes, symbols, marker, picks }
}

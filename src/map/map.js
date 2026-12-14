import { mapObjects } from './sandbox.js'
import { drawTraffic } from './traffic-layer.js'
import { fixedPosition } from '../flight/rotation.js'
import { orbitGeometry, period, coast, canPlan, sequence, cost } from '../flight/maneuvers.js'
import { PerspectiveCamera, Vector3 } from 'three'
import { clamp, measure, tau } from '../flight/sim.js'
import { space, halo } from '../render/worlds.js'
import { softwareMap } from './software-map.js'
const lerp = (a, b, t) => a + (b - a) * t
import { positions, mapTime, launchSite } from '../world/ephemeris.js'
// Physical spheres and paths share one camera in metres. Navigation
// symbols are drawn separately so tiny worlds can still be picked.
export function mapCamera() {
  const camera = new PerspectiveCamera(45, 1, 0.015, 180)
  const distance = 3.6,
    back = new Vector3()
  let frame = { x: 0, y: 0, z: 0, span: 3e10 },
    tracking = 0,
    locked = null,
    following = null,
    objects = [],
    sampledAt,
    symbols = [],
    transition,
    wheel,
    rect,
    nodes = [],
    picks = [],
    marker,
    points,
    bodies,
    changed = true
  function size(w, h) {
    const mobile = w < 760,
      left = mobile ? 0 : 318
    rect = {
      w,
      h,
      x: (w + left) * 0.5,
      y: h * (mobile ? 0.348 : 0.5),
      radius: Math.min((w - left) * 0.423, h * (mobile ? 0.2 : 0.375)),
    }
    camera.fov = (360 / Math.PI) * Math.atan(h / (2 * rect.radius * distance))
    camera.setViewOffset(w, h, w / 2 - rect.x, h / 2 - rect.y, w, h)
    orient()
    changed = true
  }
  function target(key) {
    if (typeof key === 'number') return points[key]
    const o = objects.find((o) => o.id === key)
    if (!o) return
    const p = points[o.b.id]
    return { x: p.x + o.state.x, y: p.y + o.state.y, z: o.state.z ?? 0 }
  }
  function focus(s, id, mode, instant = false, key = null) {
    locked = null
    sampledAt = mapTime(s)
    objects = mapObjects(s, sampledAt)
    following = key
    bodies = s.bodies
    points = positions(s.bodies, mapTime(s))
    const b = s.bodies[id],
      m = s.f && measure(s.f)
    const object = objects.find((o) => o.id === key)
    let fit = b.R * 2.2
    if (object?.kind === 'pilot' || (object?.owned && object.mode !== 'surface')) {
      // Frame the full ellipse while keeping the other pilot under the reticle.
      const { ap, pe } = measure(object.state)
      fit = 2 * b.R + ap + pe
    } else if (object) {
      fit = Math.max(b.R, Math.hypot(object.state.x, object.state.y, object.state.z)) * 0.95
    }
    const span =
      mode === 'center'
        ? Math.max(frame.span, fit * 0.55)
        : mode === 'object'
          ? fit
          : mode === 'plan'
            ? 1.28 *
              Math.max(
                m.ap + b.R,
                Math.min(
                  Math.max(...sequence(s.f).map((leg) => leg.prediction.result.ap)) + b.R,
                  b.soi ?? m.r * 6,
                ),
              )
            : mode === 'track'
              ? Math.max(
                  b.R * 1.45,
                  m.r * 1.15,
                  Math.min(m.r * 4, (m.ap + b.R) * 1.2),
                  s.f.transfer?.leg === 'Cruise' ? s.f.transfer.target.D * 1.12 : 0,
                )
              : mode === 'surface'
                ? b.R * 2.2
                : Math.max(b.R * 2.7, ...b.children.map((c) => c.D * 1.04))
    wheel = null
    transition = instant ? null : { from: { ...frame }, id, span, elapsed: 0 }
    if (instant) {
      tracking = id
      frame = { ...target(following ?? id), span }
    }
    changed = true
  }
  function update(s, dt, reduced = false) {
    const t = mapTime(s)
    // Other pilots advance on their own clocks, even while this map is paused.
    const live = s.fleet?.peers.length || objects.some((o) => o.kind === 'pilot')
    if (t === sampledAt && !changed && !transition && !wheel && !live) return false
    const previous = points ?? positions(s.bodies, t)
    sampledAt = t
    points = positions(s.bodies, t)
    objects = mapObjects(s, t)
    if (s.objectId && !objects.some((o) => o.id === s.objectId)) {
      const wasFollowing = following === s.objectId
      s.objectId = null
      if (wasFollowing) {
        focus(s, s.selected, 'surface', reduced, s.selected)
        return true
      }
    }
    if (following !== null && !target(following)) following = null
    const dx = points[tracking].x - previous[tracking].x,
      dy = points[tracking].y - previous[tracking].y
    // Move both endpoints in their own planetary frames, even during time warp.
    const start = transition?.from ?? frame
    start.x += dx
    start.y += dy
    const follow = following !== null && target(following)
    changed = false
    if (transition) {
      const { from, id, span } = transition
      const to = follow || points[id]
      const travel = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
      // Interpolate centre and field width together on the upper half-plane.
      // Distant transfers pull back before crossing, then approach the target.
      const length = Math.acosh(
        Math.max(1, (travel ** 2 + from.span ** 2 + span ** 2) / (2 * from.span * span)),
      )
      transition.elapsed += dt
      const a = reduced ? 1 : clamp(transition.elapsed / clamp(length * 0.085, 0.32, 1.35))
      if (a >= 1 || length < 1e-7) {
        frame = { ...to, span }
        tracking = id
        transition = null
      } else {
        const t = a * a * (3 - 2 * a)
        const A = Math.sinh((1 - t) * length) / from.span,
          B = Math.sinh(t * length) / span
        const p = B / (A + B)
        frame = {
          x: lerp(from.x, to.x, p),
          y: lerp(from.y, to.y, p),
          z: lerp(from.z, to.z, p),
          span: Math.sinh(length) / (A + B),
        }
      }
    } else if (wheel) {
      const remaining = Math.log(wheel.span / frame.span)
      const done = reduced || Math.abs(remaining) < 0.0001
      scaleAt(
        done ? wheel.span : frame.span * Math.exp(remaining * (1 - Math.exp(-dt * 18))),
        wheel.x,
        wheel.y,
        wheel.id,
      )
      if (done) wheel = null
    }
    // A continuous scroll from solar to moon scale may cross several
    // moving reference frames without an explicit focus command.
    if (!transition && follow) {
      Object.assign(frame, follow)
      tracking = typeof following === 'number' ? following : objects.find((o) => o.id === following).b.id
    } else if (!transition && locked === null) {
      let nearest = Infinity
      while (tracking && frame.span > s.bodies[tracking].D * 0.55) tracking = s.bodies[tracking].parent
      for (const b of s.bodies) {
        if (!b.id || frame.span > b.D * 0.32) continue
        const p = points[b.id],
          distance = Math.hypot(p.x - frame.x, p.y - frame.y)
        if (distance < Math.min(frame.span * 1.45, nearest)) {
          tracking = b.id
          nearest = distance
        }
      }
    }
    return true
  }
  function interrupt() {
    following = null
    locked = null
    transition = null
    wheel = null
    changed = true
  }
  // The camera and scene use one span as their unit. Keeping the origin
  // at the pivot preserves precision from solar distances down to a moon.
  function local(x, y, z = 0) {
    return new Vector3(x - frame.x, y - frame.y, z - frame.z).divideScalar(frame.span)
  }
  function project(x, y, z = 0) {
    const p = local(x, y, z)
    const depth = distance - p.dot(back)
    p.project(camera)
    return {
      x: ((1 + p.x) * rect.w) / 2,
      y: ((1 - p.y) * rect.h) / 2,
      depth,
      scale: (rect.radius * distance) / depth,
    }
  }
  function orient() {
    back.set(0, 0, 1).applyQuaternion(camera.quaternion)
    camera.position.copy(back).multiplyScalar(distance)
    camera.updateMatrixWorld()
  }
  function rotate(dx, dy) {
    const length = Math.hypot(dx, dy)
    if (!length) return
    transition = wheel = null
    changed = true
    orbitPivot(() => {
      const speed = clamp(Math.PI / Math.min(rect.w, rect.h), 0.0045, 0.0085)
      camera.rotateOnAxis(new Vector3(-dy, -dx, 0).normalize(), length * speed)
      camera.quaternion.normalize()
    })
  }
  // Orbit the picked object, preserving the player's off-centre framing.
  function orbitPivot(turn) {
    const offset =
      locked === null
        ? null
        : new Vector3().copy(frame).sub(points[locked]).applyQuaternion(camera.quaternion.clone().invert())
    turn()
    if (offset) {
      const p = offset.applyQuaternion(camera.quaternion).add(points[locked])
      frame = { ...frame, x: p.x, y: p.y, z: p.z }
    }
    orient()
  }
  function ground(s, track) {
    interrupt()
    const b = s.bodies[s.selected]
    const target = track ? s.f : launchSite(b, mapTime(s))
    const direction = new Vector3().copy(target).normalize()
    // Look a little ahead of the vehicle, north up. Once framed, the
    // camera remains inertial so the ground moves under a fixed orbit.
    const north = new Vector3(0, Math.sin(b.tilt), -Math.cos(b.tilt))
    if (track) {
      // A view out of the orbital plane separates the orbit and its projection.
      const velocity = new Vector3(target.vx, target.vy, target.vz)
      const axis = direction.clone().cross(velocity).normalize()
      direction
        .applyAxisAngle(axis, 0.42)
        .addScaledVector(axis, axis.dot(north) < 0 ? -0.72 : 0.72)
        .normalize()
    }
    camera.position.copy(direction)
    camera.up.copy(north)
    camera.lookAt(0, 0, 0)
    camera.up.set(0, 1, 0)
    orient()
  }
  function orientSol(s) {
    // Keep the current zoom. Look just off-axis so a focused planet
    // doesn't eclipse the star when the user requests a sunward view.
    const id = locked || s.selected
    if (frame.span > s.bodies[1].D * 0.15) focus(s, id, 'near', true)
    else if (frame.span < s.bodies[id].R * 1.35) focus(s, id, 'surface', true)
    interrupt()
    const fromSun = new Vector3(frame.x, frame.y, frame.z).normalize()
    camera.position.copy(fromSun)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    camera.rotateY(-Math.atan(Math.min(0.43, (rect.w * 0.29) / (rect.radius * distance))))
    camera.rotateX(-0.155)
    camera.up.set(0, 1, 0)
    orient()
  }
  function north() {
    transition = wheel = null
    changed = true
    orbitPivot(() => camera.quaternion.identity())
  }
  function screenVector(dx, dy) {
    return new Vector3(dx, -dy, 0).multiplyScalar(frame.span / rect.radius).applyQuaternion(camera.quaternion)
  }
  function move(delta) {
    frame.x += delta.x
    frame.y += delta.y
    frame.z += delta.z
  }
  function anchor(x, y) {
    const offset = screenVector(x - rect.x, y - rect.y)
    // Intersect the pointer ray with the orbital plane. At grazing angles
    // anchor to the screen plane instead of chasing an intersection at infinity.
    const eye = back.clone().multiplyScalar(distance * frame.span)
    const ray = offset.clone().sub(eye)
    const t = -(frame.z + eye.z) / ray.z
    if (t > 0.4 && t < 2) offset.copy(eye).addScaledVector(ray, t)
    return offset
  }
  function scaleAt(span, x, y, id = null) {
    if (following !== null) {
      frame.span = span
      return
    }
    const offset = id === null ? anchor(x, y) : new Vector3().copy(points[id]).sub(frame)
    move(offset.multiplyScalar(1 - span / frame.span))
    frame.span = span
  }
  function zoom(ratio, x = rect.x, y = rect.y, direct = false) {
    if (following !== null) {
      const p = target(following)
      if (!p) return
      const minimum = typeof following === 'number' ? bodies[following].R * 0.74 : 30000
      const span = clamp(
        (wheel?.span ?? transition?.span ?? frame.span) * ratio,
        minimum,
        Math.max(8e10, bodies[5].D * 3),
      )
      transition = null
      Object.assign(frame, p)
      wheel = direct ? null : { span, x, y }
      if (direct) frame.span = span
      changed = true
      return
    }
    // Wheel over a marker, label or visible surface to follow that object.
    // Use its actual depth even if the orbital plane is edge-on.
    const hit = pickBody(x, y)
    const id = hit?.id ?? (wheel?.id != null && Math.hypot(x - wheel.x, y - wheel.y) < 14 ? wheel.id : null)
    let minimum = 30000
    if (id !== null) {
      // Put the pivot at the picked depth without moving the eye. This also
      // makes the scale bar correct when zooming toward a distant planet.
      const offset = new Vector3().copy(points[id]).sub(frame).dot(back)
      const next = frame.span - offset / distance
      if (next <= 0) return
      if (wheel) wheel.span *= next / frame.span
      move(back.clone().multiplyScalar(offset))
      frame.span = next
      minimum = Math.max(minimum, bodies[id].R * 0.74)
    } else {
      const target = anchor(x, y)
      for (const body of bodies) {
        const p = points[body.id]
        const gap = Math.hypot(p.x - frame.x - target.x, p.y - frame.y - target.y, frame.z + target.z)
        if (gap <= body.R * 1.5) minimum = Math.max(minimum, body.R * 0.74)
      }
    }
    const span = clamp(
      (direct ? frame.span : (wheel?.span ?? frame.span)) * ratio,
      Math.min(minimum, frame.span),
      Math.max(8e10, bodies[5].D * 3),
    )
    interrupt()
    if (id !== null && ratio < 1) {
      tracking = locked = id
    }
    if (direct) scaleAt(span, x, y, id)
    else wheel = { span, x, y, id }
    return locked
  }
  function pan(dx, dy, x = rect.x, y = rect.y) {
    interrupt()
    const factor = 1 - anchor(x, y).dot(back) / (frame.span * distance)
    move(screenVector(-dx, -dy).multiplyScalar(factor))
  }
  function onMarker(x, y) {
    return !!marker && Math.hypot(marker.x - x, marker.y - y) < 17
  }
  function pickOrbit(x, y, tolerance = 10) {
    let best = tolerance * tolerance,
      angle
    for (let i = 1; i < picks.length; i++) {
      const a = picks[i - 1],
        b = picks[i]
      if (!a || !b) continue
      const dx = b.x - a.x,
        dy = b.y - a.y
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))
      const d = (a.x + dx * t - x) ** 2 + (a.y + dy * t - y) ** 2
      if (d < best) {
        best = d
        angle = ((i - 1 + t) * tau) / 960
      }
    }
    return angle
  }
  function draw(g, s, renderMap = softwareMap) {
    const { w, h } = rect,
      small = w < 760
    const scale = rect.radius / frame.span
    nodes = []
    space(g, w, h, 0, false)
    const f = s.f,
      placed = []
    function label(x, y, name, color = '#f0f6ff') {
      if (x < 0 || x > w || y < 0 || y > h) return
      g.font = '600 ' + (small ? 12 : 14) + 'px "Inter Tight Variable"'
      const width = g.measureText(name).width + 12
      for (const dir of [0, 1, -1, 2, -2]) {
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
    const orbits = []
    for (const b of s.bodies.slice(1)) {
      const parent = points[b.parent],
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
    symbols = []
    const traffic = []
    for (const o of objects) {
      if (o.id === 'active' || (s.showTraffic === false && o.id !== s.objectId)) continue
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
          path = Array.from({ length: 193 }, (_, i) =>
            curve.point(curve.angle + ((i - 96) * 12) / (96 * radius)),
          )
        }
        orbits.push({
          id: o.id,
          traffic: o.owned ? 'owned' : o.kind,
          selected,
          arc: path.filter(Boolean).map((q) => local(p.x + q.x, p.y + q.y, q.z)),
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
    const origin = f && points[f.b.id]
    const shipPoint = (p) => project(origin.x + p.x, origin.y + p.y, p.z)
    const behind = (v) => nodes.some((o) => o.depth < v.depth && Math.hypot(o.x - v.x, o.y - v.y) < o.r)
    marker = null
    picks = []
    const legs = f?.node ? sequence(f) : []
    const plan = legs.at(-1)?.prediction
    const orbitSize = f?.orbit ? (measure(f).ap + f.b.R) * scale : 0
    const interactive = legs.length < 2 && canPlan(f) && !f.node?.armed && orbitSize > 25
    const path = f && orbitGeometry(f),
      preview = [],
      trajectory = []
    if (path && (path.m.r * scale > 5 || orbitSize > 5 || (plan && (plan.result.ap + f.b.R) * scale > 5))) {
      for (let i = 0; i <= 960; i++) {
        const p = path.point((i * tau) / 960)
        trajectory.push(p && local(origin.x + p.x, origin.y + p.y, p.z))
        if (interactive) {
          const q = p && shipPoint(p)
          picks.push(q && q.depth > camera.near && !behind(q) ? q : null)
        }
      }
      // Only show the forward branch, stopping at impact or escape.
      if (plan?.path && cost(legs.at(-1).cursor.node) > 0) {
        const { path: next } = plan
        for (let i = 0; i <= 960; i++) {
          const a = next.angle + (i * tau) / 960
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
        function surface(p) {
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
            const q = surface(fixedPosition({ ...coast(f, dt), t: dt }))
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
    symbols = drawTraffic(g, traffic, behind, label, nodes, s)
    if (f) {
      if (trajectory.length && (!f.orbit || orbitSize > 25)) {
        for (const [a, name] of [
          [0, 'Pe'],
          [Math.PI, 'Ap'],
        ]) {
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
            const q = shipPoint(path.point((j * tau) / 480))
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
      if (preview.length && plan.result.e > 1e-5) {
        for (const [a, name] of [
          [Math.PI, 'Ap'],
          [0, 'Pe'],
        ]) {
          const sweep = (a - plan.path.angle + tau) % tau
          if (sweep > ((preview.length - 1) * tau) / 960) continue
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
            legs.length > 1 ? 'Node ' + legs.length : f.node.armed ? 'Burn' : 'Node',
            '#ffda83',
          )
        }
      }
      const v = shipPoint(f)
      if (v.depth > camera.near) {
        const tag = s.objectId === 'active' ? label(v.x, v.y - 19, s.name, '#ffc38d') : null
        symbols.unshift({ ...v, id: 'active', tag })
      }
      const m = measure(f),
        e = Math.sin(f.pitch) * Math.cos(f.yaw),
        n = Math.sin(f.pitch) * Math.sin(f.yaw),
        u = Math.cos(f.pitch)
      const axis = shipPoint({
        x: f.x + 1000 * (m.ux * u + m.ex * e + m.nx * n),
        y: f.y + 1000 * (m.uy * u + m.ey * e + m.ny * n),
        z: f.z + 1000 * (m.uz * u + m.nz * n),
      })
      g.save()
      if (v.depth <= camera.near) g.globalAlpha = 0
      else if (behind(v)) g.globalAlpha = 0.42
      g.translate(v.x, v.y)
      if (f.b.R * scale < 20) g.scale(0.56, 0.56)
      g.rotate(Math.atan2(axis.x - v.x, v.y - axis.y))
      g.beginPath()
      g.moveTo(0, -12)
      g.lineTo(8, 9)
      g.lineTo(0, 6)
      g.lineTo(-8, 9)
      g.closePath()
      g.fillStyle = '#ff712f'
      g.strokeStyle = 'white'
      g.stroke()
      g.fill()
      g.restore()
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
  }
  function pickBody(x, y) {
    const distance = (p) => Math.hypot(x - p.x, y - p.y)
    const body = nodes.find((p) => !p.hidden && distance(p) <= p.r)
    const label = nodes.find(({ tag: t }) => t && x >= t.x && x <= t.x + t.width && y >= t.y && y <= t.y + 20)
    const near = nodes
      .filter((p) => !p.hidden && distance(p) < p.r + 10)
      .sort((a, b) => distance(a) - distance(b))[0]
    return body || label || near
  }
  return {
    project,
    onMarker,
    pickOrbit,
    draw,
    update,
    focus,
    pan,
    rotate,
    zoom,
    north,
    orientSol,
    ground,
    size,
    get following() {
      return following
    },
    release: interrupt,
    get span() {
      return frame.span
    },
    hit(x, y) {
      const symbol =
        symbols.find((p) => Math.hypot(p.x - x, p.y - y) < 10) ||
        symbols.find(({ tag: t }) => t && x >= t.x && x <= t.x + t.width && y >= t.y && y <= t.y + 20)
      return symbol?.id ?? pickBody(x, y)?.id
    },
  }
}

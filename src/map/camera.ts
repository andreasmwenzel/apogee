import type { Vector3Like } from 'three'
import type { Body } from '../world/system.ts'
import type { MapState, MapObject, MapKey } from './sandbox.ts'
import type { Point, Frame, Viewport, BodyMarker, ShipMarker, MapContext, MapRenderer } from './types.ts'
import { mapObjects } from './sandbox.ts'
import { drawMap, orbitSegments } from './draw.ts'
import { sequence } from '../flight/maneuvers.ts'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { clamp, measure, tau } from '../flight/sim.ts'
import { positions, mapTime, launchSite } from '../world/ephemeris.ts'
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
// Physical spheres and paths share one camera in metres. Navigation
// symbols are drawn separately so tiny worlds can still be picked.
export function mapCamera() {
  const camera = new PerspectiveCamera(45, 1, 0.015, 180)
  const distance = 3.6,
    back = new Vector3()
  let frame: Frame = { x: 0, y: 0, z: 0, span: 3e10 },
    tracking = 0,
    locked: number | null = null,
    following: MapKey | null = null,
    objects: MapObject[] = [],
    sampledAt: number | undefined,
    symbols: ShipMarker[] = [],
    transition: { from: Frame; id: number; span: number; elapsed: number } | null,
    wheel: { span: number; x: number; y: number; id?: number | null } | null,
    rect: Viewport,
    nodes: BodyMarker[] = [],
    picks: (Point | null)[] = [],
    marker: Point | null,
    points: Vector3Like[],
    bodies: Body[],
    // A launch site view turns with its world as the clock runs.
    site: { id: number; at: Vector3 } | null = null,
    closeView = false,
    changed = true
  function size(w: number, h: number) {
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
  function target(key: MapKey) {
    if (typeof key === 'number') return points[key]
    const o = objects.find((o) => o.id === key)
    if (!o) return
    const p = points[o.b.id]
    return { x: p.x + o.state.x, y: p.y + o.state.y, z: o.state.z ?? 0 }
  }
  function focus(s: MapState, id: number, mode: string, instant = false, key: MapKey | null = null) {
    locked = null
    site = null
    const now = mapTime(s)
    sampledAt = now
    objects = mapObjects(s, now)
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
      if (Number.isFinite(ap)) fit = 2 * b.R + ap + pe
    } else if (object) {
      fit = Math.max(b.R, Math.hypot(object.state.x, object.state.y, object.state.z)) * 0.95
    }
    let span =
      mode === 'center'
        ? Math.max(frame.span, fit * 0.55)
        : mode === 'object'
          ? fit
          : mode === 'plan' && m && s.f
            ? 1.28 *
              Math.max(
                m.ap + b.R,
                Math.min(
                  Math.max(...sequence(s.f).map((leg) => leg.prediction.result.ap)) + b.R,
                  b.soi ?? m.r * 6,
                ),
              )
            : mode === 'track' && m && s.f
              ? Math.max(b.R * 1.45, m.r * 1.15, Math.min(m.r * 4, (m.ap + b.R) * 1.2))
              : mode === 'surface'
                ? b.R * 2.2
                : Math.max(b.R * 2.7, ...b.children.map((c) => c.D * 1.04))
    // Resolve individual pieces at metre scales. Keep the local view while switching targets.
    closeView = mode === 'debris' || object?.kind === 'debris'
    if (mode === 'debris') span = 380
    if (mode === 'center' && object?.kind === 'debris') span = frame.span
    wheel = null
    transition = instant ? null : { from: { ...frame }, id, span, elapsed: 0 }
    if (instant) {
      tracking = id
      frame = { ...(target(following ?? id) ?? points[id]), span }
    }
    changed = true
  }
  function update(s: MapState, dt: number, reduced = false) {
    const t = mapTime(s)
    // Other pilots advance on their own clocks, even while this map is paused.
    const live = s.fleet?.peers.length || objects.some((o) => o.kind === 'pilot')
    if (t === sampledAt && !changed && !transition && !wheel && !live) return false
    const previous = points ?? positions(s.bodies, t)
    sampledAt = t
    points = positions(s.bodies, t)
    objects = mapObjects(s, t)
    if (site) turnWith(s.bodies[site.id], t, site)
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
      tracking =
        typeof following === 'number'
          ? following
          : (objects.find((o) => o.id === following)?.b.id ?? tracking)
    } else if (!transition && locked === null) {
      let nearest = Infinity
      while (tracking && frame.span > s.bodies[tracking].D * 0.55) tracking = s.bodies[tracking].parent ?? 0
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
    site = null
    transition = null
    wheel = null
    changed = true
  }
  // The camera and scene use one span as their unit. Keeping the origin
  // at the pivot preserves precision from solar distances down to a moon.
  function local(x: number, y: number, z = 0) {
    return new Vector3(x - frame.x, y - frame.y, z - frame.z).divideScalar(frame.span)
  }
  function project(x: number, y: number, z = 0) {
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
  function rotate(dx: number, dy: number) {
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
  function orbitPivot(turn: () => void) {
    const offset =
      locked === null
        ? null
        : new Vector3().copy(frame).sub(points[locked]).applyQuaternion(camera.quaternion.clone().invert())
    turn()
    if (offset && locked !== null) {
      const p = offset.applyQuaternion(camera.quaternion).add(points[locked])
      frame = { ...frame, x: p.x, y: p.y, z: p.z }
    }
    orient()
  }
  function axis(b: Body) {
    return new Vector3(0, Math.sin(b.tilt), -Math.cos(b.tilt))
  }
  // Rotate the view about the spin axis by the angle the site has turned.
  function turnWith(b: Body, t: number, from: { at: Vector3 }) {
    const spin = axis(b),
      to = new Vector3().copy(launchSite(b, t))
    const a = from.at.clone().projectOnPlane(spin),
      c = to.clone().projectOnPlane(spin)
    from.at = to
    const angle = Math.atan2(spin.dot(a.clone().cross(c)), a.dot(c))
    if (!angle) return
    camera.quaternion.premultiply(new Quaternion().setFromAxisAngle(spin, angle))
    orient()
  }
  function ground(s: MapState, track: boolean) {
    interrupt()
    const b = s.bodies[s.selected]
    const target = track && s.f ? s.f : launchSite(b, mapTime(s))
    if (!track) site = { id: b.id, at: new Vector3().copy(target) }
    const direction = new Vector3().copy(target).normalize()
    // Look a little ahead of the vehicle, north up. Once framed, the
    // camera remains inertial so the ground moves under a fixed orbit.
    const north = axis(b)
    if (track && s.f) {
      // A view out of the orbital plane separates the orbit and its projection.
      const velocity = new Vector3(s.f.vx, s.f.vy, s.f.vz)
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
  function orientSol(s: MapState) {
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
    site = null
    changed = true
    orbitPivot(() => camera.quaternion.identity())
  }
  function screenVector(dx: number, dy: number) {
    return new Vector3(dx, -dy, 0).multiplyScalar(frame.span / rect.radius).applyQuaternion(camera.quaternion)
  }
  function move(delta: Vector3Like) {
    frame.x += delta.x
    frame.y += delta.y
    frame.z += delta.z
  }
  function anchor(x: number, y: number) {
    const offset = screenVector(x - rect.x, y - rect.y)
    // Intersect the pointer ray with the orbital plane. At grazing angles
    // anchor to the screen plane instead of chasing an intersection at infinity.
    const eye = back.clone().multiplyScalar(distance * frame.span)
    const ray = offset.clone().sub(eye)
    const t = -(frame.z + eye.z) / ray.z
    if (t > 0.4 && t < 2) offset.copy(eye).addScaledVector(ray, t)
    return offset
  }
  function scaleAt(span: number, x: number, y: number, id: number | null = null) {
    if (following !== null) {
      frame.span = span
      return
    }
    const offset = id === null ? anchor(x, y) : new Vector3().copy(points[id]).sub(frame)
    move(offset.multiplyScalar(1 - span / frame.span))
    frame.span = span
  }
  function zoom(ratio: number, x = rect.x, y = rect.y, direct = false) {
    if (following !== null) {
      const p = target(following)
      if (!p) return
      const minimum = typeof following === 'number' ? bodies[following].R * 0.74 : closeView ? 40 : 30000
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
    const hit = closeView ? undefined : pickBody(x, y)
    const id = hit?.id ?? (wheel?.id != null && Math.hypot(x - wheel.x, y - wheel.y) < 14 ? wheel.id : null)
    let minimum = closeView ? 40 : 30000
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
    } else if (!closeView) {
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
  function pan(dx: number, dy: number, x = rect.x, y = rect.y) {
    interrupt()
    const factor = 1 - anchor(x, y).dot(back) / (frame.span * distance)
    move(screenVector(-dx, -dy).multiplyScalar(factor))
  }
  function onMarker(x: number, y: number) {
    return !!marker && Math.hypot(marker.x - x, marker.y - y) < 17
  }
  function pickOrbit(x: number, y: number, tolerance = 10) {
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
        angle = ((i - 1 + t) * tau) / orbitSegments
      }
    }
    return angle
  }
  function draw(g: MapContext, s: MapState, renderMap?: MapRenderer) {
    const hits = drawMap(g, s, { rect, frame, points, objects, camera, local, project }, renderMap)
    nodes = hits.nodes
    symbols = hits.symbols
    marker = hits.marker
    picks = hits.picks
  }
  function pickBody(x: number, y: number) {
    const distance = (p: Point) => Math.hypot(x - p.x, y - p.y)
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
    hit(x: number, y: number) {
      const symbol =
        symbols
          .filter((p) => Math.hypot(p.x - x, p.y - y) < 10)
          .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] ||
        symbols.find(({ tag: t }) => t && x >= t.x && x <= t.x + t.width && y >= t.y && y <= t.y + 20)
      return symbol?.id ?? pickBody(x, y)?.id
    },
  }
}

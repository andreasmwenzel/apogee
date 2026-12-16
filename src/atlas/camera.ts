import type { Vector } from '../world/ephemeris.ts'
import { clamp } from '../flight/orbital-math.ts'
import { separation } from './model.ts'

export interface View extends Vector {
  focus: number
  // Metres from the middle of the map to its nearest edge.
  span: number
  yaw: number
  tilt: number
}
interface Trip {
  from: Vector & { span: number }
  to: Vector & { span: number }
  // Pull back this far before crossing between distant places.
  peak: number
  progress: number
}
const smooth = (u: number) => u * u * (3 - 2 * u)
const mix = (a: number, b: number, u: number) => a + (b - a) * u
const zoom = (a: number, b: number, u: number) => Math.exp(mix(Math.log(a), Math.log(b), u))
export const limits = { near: 40, far: 4.5e10 }
const bound = (span: number) => clamp(span, limits.near, limits.far)

// An orthographic camera in a moving body's frame. Coordinates stay in double precision near that body,
// so the same view can show the whole system or a hop from the launchpad.
export function atlasCamera(focus = 0, span = 2.8e10) {
  const view: View = { focus, span, x: 0, y: 0, z: 0, yaw: 0, tilt: 0 }
  let trip: Trip | null = null
  // Distance from a followed ship, in spans. Scaling it with the view keeps the ship in sight.
  let lag: Vector | null = null

  function refocus(id: number, t: number) {
    if (id === view.focus) return
    const d = separation(view.focus, id, t)
    for (const p of trip ? [view, trip.from, trip.to] : [view]) {
      p.x += d.x
      p.y += d.y
    }
    view.focus = id
  }
  function go(id: number, center: Vector, to: number, t: number, instant = false) {
    trip = lag = null
    refocus(id, t)
    const target = { x: center.x, y: center.y, z: center.z, span: bound(to) }
    if (instant) {
      Object.assign(view, target)
      return
    }
    const { x, y, z, span } = view
    const travel = Math.hypot(x - target.x, y - target.y, z - target.z)
    const peak = travel > 2.5 * Math.max(span, target.span) ? bound(travel * 0.7) : 0
    trip = { from: { x, y, z, span }, to: target, peak, progress: 0 }
  }
  function update(dt: number) {
    if (!trip) return false
    trip.progress = Math.min(1, trip.progress + dt / (trip.peak ? 1.7 : 1))
    const { from, to, peak, progress } = trip
    let u: number
    if (peak) {
      view.span =
        progress < 0.5
          ? zoom(from.span, peak, smooth(progress * 2))
          : zoom(peak, to.span, smooth(progress * 2 - 1))
      u = smooth(clamp((progress - 0.3) / 0.4))
    } else {
      const eased = smooth(progress)
      view.span = zoom(from.span, to.span, eased)
      // Keep the destination's screen position steady while the scale changes.
      u =
        Math.abs(Math.log(from.span / to.span)) > 0.05
          ? (view.span - from.span) / (to.span - from.span)
          : eased
    }
    for (const k of ['x', 'y', 'z'] as const) view[k] = mix(from[k], to[k], u)
    if (progress >= 1) {
      Object.assign(view, to)
      trip = null
    }
    return true
  }
  // A world vector for a screen offset in metres, with up pointing to the top of the map.
  function across(right: number, up: number): Vector {
    const c = Math.cos(view.yaw),
      s = Math.sin(view.yaw),
      ct = Math.cos(view.tilt)
    return { x: c * right + s * ct * up, y: -s * right + c * ct * up, z: Math.sin(view.tilt) * up }
  }
  function shift(right: number, up: number) {
    const d = across(right, up)
    view.x += d.x
    view.y += d.y
    view.z += d.z
  }
  return {
    view,
    across,
    go,
    refocus,
    update,
    follow(id: number, p: Vector, span: number, t: number, dt: number, instant = false) {
      trip = null
      refocus(id, t)
      lag ??= { x: (view.x - p.x) / view.span, y: (view.y - p.y) / view.span, z: (view.z - p.z) / view.span }
      const decay = instant ? 0 : Math.exp(-4 * dt)
      view.span = zoom(bound(span), view.span, decay)
      for (const k of ['x', 'y', 'z'] as const) {
        lag[k] *= decay
        if (Math.abs(lag[k]) < 1e-4) lag[k] = 0
        view[k] = p[k] + lag[k] * view.span
      }
    },
    pan(dx: number, dy: number, unit: number) {
      trip = lag = null
      shift((-dx * view.span) / unit, (dy * view.span) / unit)
    },
    // Keep the point beneath the cursor fixed. Coordinates are pixels from the middle of the map.
    scale(factor: number, x: number, y: number, unit: number) {
      trip = lag = null
      const before = view.span
      view.span = bound(before * factor)
      const moved = (before - view.span) / unit
      shift(x * moved, -y * moved)
    },
    turn(yaw: number, tilt: number) {
      view.yaw += yaw
      view.tilt = clamp(view.tilt + tilt, 0, 1.45)
    },
  }
}
export type AtlasCamera = ReturnType<typeof atlasCamera>

// Screen x and y from the middle of the map. Larger depths are nearer to the viewer.
export function projector(view: View, w: number, h: number, unit = Math.min(w, h) / 2) {
  const c = Math.cos(view.yaw),
    s = Math.sin(view.yaw),
    ct = Math.cos(view.tilt),
    st = Math.sin(view.tilt),
    k = unit / view.span
  return (px: number, py: number, pz: number) => {
    const dx = px - view.x,
      dy = py - view.y,
      dz = pz - view.z
    const up = s * dx + c * dy
    return {
      x: w / 2 + (c * dx - s * dy) * k,
      y: h / 2 - (ct * up + st * dz) * k,
      depth: (ct * dz - st * up) * k,
    }
  }
}

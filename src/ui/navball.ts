import { required } from '../required.ts'
import type { Flight, Measurement } from '../flight/sim.ts'
import { burnTarget } from '../flight/maneuvers.ts'
import { approach } from '../flight/docking.ts'

import { rad, tau, clamp } from '../flight/sim.ts'
// Project a local east/north/up direction into the pilot's view.
export function projection(f: Pick<Flight, 'pitch' | 'yaw' | 'bank'>) {
  const cp = Math.cos(f.pitch),
    sp = Math.sin(f.pitch),
    cy = Math.cos(f.yaw),
    sy = Math.sin(f.yaw),
    cb = Math.cos(f.bank),
    sb = Math.sin(f.bank)
  return (east: number, north: number, up: number) => {
    const side = east * sy - north * cy,
      along = east * cy + north * sy,
      vertical = sp * up - cp * along
    return [cb * side + sb * vertical, sb * side - cb * vertical, cp * up + sp * along]
  }
}
function local(m: Measurement, x: number, y: number, z: number) {
  return {
    v: Math.hypot(x, y, z),
    vt: x * m.ex + y * m.ey,
    vn: x * m.nx + y * m.ny + z * m.nz,
    vr: x * m.ux + y * m.uy + z * m.uz,
  }
}
export function navigationTarget(f: Flight, m: Measurement) {
  const burn = burnTarget(f)
  if (burn) return { ...local(m, burn.x, burn.y, burn.z), station: false, relative: undefined }
  if (f.dock && !f.docked) {
    const p = approach(f)
    return { ...local(m, p.x, p.y, p.z), station: true, relative: local(m, p.vx, p.vy, p.vz) }
  }
}

export function navball(
  canvas: HTMLCanvasElement | null,
  f: Pick<Flight, 'pitch' | 'yaw' | 'bank'>,
  motion: { v: number; vr: number; vt: number; vn: number },
  target?: ReturnType<typeof navigationTarget>,
) {
  if (!canvas) return
  const g = required(canvas.getContext('2d')),
    project = projection(f)
  const r = 90
  g.setTransform(2, 0, 0, 2, 208, 208)
  g.clearRect(-104, -104, 208, 208)
  function circle(x: number, y: number, r: number, fill?: string | CanvasGradient) {
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    } else g.stroke()
  }
  circle(0, 0, 103, '#07101e')
  circle(0, 0, 100, '#34455a')
  circle(0, 0, 97, '#0f1926')
  for (let i = 0; i < 72; i++) {
    g.rotate(tau / 72)
    g.fillStyle = i % 6 ? '#8093a6' : '#ffffff'
    g.fillRect(-0.65, -98, 1.3, i % 6 ? 3 : 6)
  }
  g.save()
  circle(0, 0, r, '#a8592a')
  g.clip()
  // The zenith projected on the ball defines the visible horizon ellipse.
  const [x, y, z] = project(0, 0, 1)
  g.save()
  g.rotate(Math.atan2(y, x))
  g.beginPath()
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
  for (let a = 90; a >= -90; a -= 2) g.lineTo(-z * r * Math.cos(rad * a), r * Math.sin(rad * a))
  g.fillStyle = '#1676b7'
  g.fill()
  g.restore()
  function coords(lon: number, lat: number) {
    const p = project(
      Math.cos(lon * rad) * Math.cos(lat * rad),
      Math.sin(lon * rad) * Math.cos(lat * rad),
      Math.sin(lat * rad),
    )
    return [p[0] * r, p[1] * r, p[2]]
  }
  function curve(a: number, b: number, fn: (angle: number) => number[], color: string, width: number) {
    g.beginPath()
    g.strokeStyle = color
    g.lineWidth = width
    let visible = false
    for (let i = a; i <= b; i += 2) {
      const [x, y, z] = fn(i)
      if (z < 0) {
        visible = false
        continue
      }
      if (visible) g.lineTo(x, y)
      else g.moveTo(x, y)
      visible = true
    }
    g.stroke()
  }
  for (let lon = 0; lon < 360; lon += 15)
    curve(
      -90,
      90,
      (a) => coords(lon, a),
      lon === 90 ? '#ffdf92' : lon % 45 ? '#afdcf562' : '#d0edffb8',
      lon % 45 ? 0.6 : 1.1,
    )
  for (let lat = -75; lat <= 75; lat += 15)
    curve(0, 360, (a) => coords(a, lat), lat ? '#e5f6ff99' : '#fff0bd', lat ? 0.9 : 2.4)
  const shadow = g.createRadialGradient(-20, -30, 12, 0, 0, 92)
  shadow.addColorStop(0, '#a1daff33')
  shadow.addColorStop(0.63, '#00172916')
  shadow.addColorStop(1, '#00132aaa')
  circle(0, 0, 90, shadow)
  g.font = 'bold 10px sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (let lon = 0; lon < 360; lon += 45)
    for (let lat = -60; lat <= 60; lat += 30) {
      const [x, y, z] = coords(lon, lat)
      if (z < 0.32) continue
      g.fillStyle = '#f7fbff'
      g.shadowColor = '#06243e'
      g.shadowBlur = 3
      g.fillText(lat ? String(lat) : ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'][lon / 45], x, y - 4)
      g.shadowBlur = 0
    }
  const m = target?.relative ?? motion
  if (m.v > (target?.relative ? 0.01 : 0.25)) {
    const [dx, dy, depth] = project(m.vt / m.v, m.vn / m.v, m.vr / m.v)
    const sign = depth >= 0 ? 1 : -1,
      k = (sign * clamp(r * Math.hypot(dx, dy), 0, 79)) / (Math.hypot(dx, dy) || 1)
    g.save()
    g.translate(k * dx, k * dy)
    g.lineWidth = 2.15
    g.strokeStyle = sign > 0 ? '#bdff63' : '#ff95cd'
    circle(0, 0, 7.8)
    for (let i = 0; i < 3; i++) {
      g.beginPath()
      g.moveTo(0, -8)
      g.lineTo(0, -14)
      g.stroke()
      g.rotate(tau / 3)
    }
    if (sign < 0) {
      g.beginPath()
      g.moveTo(-5, 5)
      g.lineTo(5, -5)
      g.moveTo(-5, -5)
      g.lineTo(5, 5)
      g.stroke()
    }
    g.restore()
  }
  if (target && target.v > 0.001) {
    const [dx, dy, depth] = project(target.vt / target.v, target.vn / target.v, target.vr / target.v)
    const k = (depth < 0 ? -1 : 1) * Math.min(r, 75 / (Math.hypot(dx, dy) || 1))
    g.save()
    g.translate(k * dx, k * dy)
    g.beginPath()
    if (target.station) g.rect(-10, -10, 20, 20)
    else {
      g.moveTo(0, -13)
      g.lineTo(13, 0)
      g.lineTo(0, 13)
      g.lineTo(-13, 0)
      g.closePath()
    }
    if (depth < 0) {
      g.moveTo(-5, -5)
      g.lineTo(5, 5)
      g.moveTo(-5, 5)
      g.lineTo(5, -5)
    }
    g.lineWidth = 5
    g.strokeStyle = '#142136'
    g.stroke()
    g.lineWidth = 2.5
    g.strokeStyle = target.station ? '#75f8ff' : '#ffd65e'
    g.stroke()
    g.restore()
  }
  g.restore()
  g.lineJoin = 'round'
  for (const [color, width] of [
    ['#1c2336', 5],
    ['#ffbe48', 2.8],
  ] as const) {
    g.lineWidth = width
    g.strokeStyle = color
    g.beginPath()
    g.moveTo(-32, 0)
    g.lineTo(-14, 0)
    g.lineTo(-8, 6)
    g.moveTo(8, 6)
    g.lineTo(14, 0)
    g.lineTo(32, 0)
    g.stroke()
    circle(0, 0, 2.5, color)
  }
}

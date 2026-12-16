import type { MapContext, BodyMarker } from '../src/map/types.ts'
import type { MapState } from '../src/map/sandbox.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { system, start, defaults, position } from '../src/flight/sim.ts'
import { mapCamera } from '../src/map/camera.ts'

function setup() {
  const bodies = system(),
    s = { bodies, selected: 2, f: start(bodies, 2, defaults) }
  const map = mapCamera()
  map.size(1280, 726)
  map.focus(s, 2, 'near', true)
  return { map, s }
}
const close = (a: number | undefined, b: number) => {
  assert.ok(a !== undefined && Math.abs(a - b) < 1e-4, `${a} should be near ${b}`)
}

await test('a drag interrupts an easing zoom at the visible scale', () => {
  const { map, s } = setup()
  map.zoom(0.4)
  map.update(s, 0.01)
  const visible = map.span
  map.pan(1, 0)
  map.update(s, 0.25)
  close(map.span, visible)
})
await test('zooming and panning a tilted local map retain its moving origin', () => {
  const { map, s } = setup()
  map.rotate(100, 60)
  map.zoom(0.65)
  map.update(s, 0.1, true)
  map.pan(44, -19)
  s.f.t = 30000
  map.update(s, 0.1)
  const p = position(s.f.b, s.f.t),
    onScreen = map.project(p.x, p.y)
  close(onScreen.x, 799 + 44)
  close(onScreen.y, 363 - 19)
})
await test('the pointer anchor stays still on every frame of a wheel zoom', () => {
  const { map, s } = setup()
  map.rotate(90, 50)
  const p = position(s.f.b, 0)
  map.pan(100, 50)
  map.zoom(0.16, 899, 413)
  for (let i = 0; i < 60; i++) {
    map.update(s, 1 / 60)
    const a = map.project(p.x, p.y)
    close(a.x, 899)
    close(a.y, 413)
  }
})

await test('scrolling directly into a planet adopts its reference frame at warp', () => {
  const { map, s } = setup()
  const terra = position(s.bodies[2], 0)
  map.focus(s, 0, 'system', true)
  const aim = map.project(terra.x, terra.y)
  map.zoom(0.0005, aim.x, aim.y, true)
  map.update(s, 0.01)
  s.f.t = 5000
  map.update(s, 0.01)
  const next = position(s.bodies[2], s.f.t)
  close(map.project(next.x, next.y).x, aim.x)
  close(map.project(next.x, next.y).y, aim.y)
})
await test('a focus flight across the solar system arrives at a moving moon', () => {
  const { map, s } = setup()
  map.focus(s, 13, 'surface')
  let peak = 0
  for (let i = 0; i < 100; i++) {
    s.f.t += 40
    map.update(s, 1 / 60)
    peak = Math.max(peak, map.span)
    assert.ok(Number.isFinite(map.span) && map.span > 0)
  }
  assert.ok(peak > 1e9)
  const planet = position(s.bodies[5], s.f.t),
    moon = position(s.bodies[13], s.f.t)
  const end = map.project(planet.x + moon.x, planet.y + moon.y)
  close(end.x, 799)
  close(end.y, 363)
  close(map.span, 2.2 * s.bodies[13].R)
})

await test('opposite tilts bring the near side closer and move the far side away', () => {
  const { map, s } = setup()
  map.focus(s, 0, 'system', true)
  const nix = position(s.bodies[5], 0)
  const initial = map.project(nix.x, nix.y)
  map.rotate(0, 190)
  const near = map.project(nix.x, nix.y)
  map.rotate(0, -380)
  const far = map.project(nix.x, nix.y)
  assert.ok(Math.abs(near.x - far.x) > 10 && Math.abs(near.y - far.y) > 10)
  map.north()
  close(map.project(nix.x, nix.y).x, initial.x)
  close(map.project(nix.x, nix.y).y, initial.y)
})
await test('the camera can pass through edge-on and still pan and zoom', () => {
  const { map, s } = setup()
  const p = position(s.f.b, 0)
  map.rotate(0, 400)
  assert.ok(map.project(p.x, p.y + 1000000).y > 363)
  map.pan(80, 45)
  map.zoom(0.7, 879, 408, true)
  const q = map.project(p.x, p.y)
  close(q.x, 879)
  close(q.y, 408)
})

await test('zoom stays outside the globe at close range', () => {
  const { map, s } = setup()
  map.focus(s, 2, 'surface', true)
  map.rotate(347, 208)
  map.zoom(0.001, 799, 363, true)
  assert.ok(map.span * 3.6 > s.bodies[2].R)
})

import { positions } from '../src/world/ephemeris.ts'
type Camera = ReturnType<typeof mapCamera>
function frameNodes(map: Camera, s: MapState, drawing: Partial<MapContext> = {}) {
  const op = () => {}
  const gradient = () => ({ addColorStop: op })
  const ctx: MapContext = {
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    measureText: () => ({ width: 40 }),
    beginPath: op,
    arc: op,
    bezierCurveTo: op,
    closePath: op,
    clip: op,
    drawImage: op,
    fill: op,
    fillRect: op,
    fillText: op,
    lineTo: op,
    moveTo: op,
    rect: op,
    restore: op,
    rotate: op,
    save: op,
    scale: op,
    setLineDash: op,
    stroke: op,
    strokeRect: op,
    translate: op,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    globalAlpha: 1,
    lineJoin: 'round',
    lineWidth: 1,
    shadowBlur: 0,
    shadowColor: '',
    textAlign: 'start',
    ...drawing,
  }
  let visible: BodyMarker[] = []
  map.draw(ctx, s, (_g, _cam, nodes) => {
    visible = nodes
  })
  return visible
}
await test('world meshes keep physical radii even when smaller than a pixel', () => {
  for (const scale of [1, 'full'] as const) {
    const map = mapCamera(),
      s = { bodies: system(scale, true), selected: 2 }
    map.size(1280, 726)
    map.focus(s, 0, 'system', true)
    const nodes = frameNodes(map, s)
    assert.equal(nodes.length, s.bodies.length)
    for (const node of nodes) close(node.radius * map.span, node.body.R)
  }
})
await test('zooming on an edge-on moving moon retains the moon from system scale to close view', () => {
  const { map, s } = setup()
  map.rotate(0, Math.PI / 2 / 0.0045)
  s.selected = 6
  for (let i = 0; i < 46; i++) {
    const p = positions(s.bodies, s.f.t)[6]
    const aim = map.project(p.x, p.y)
    const nodes = frameNodes(map, s)
    assert.ok(
      nodes.some((n) => n.id === 6),
      'lost moon at span ' + map.span,
    )
    map.zoom(0.7, aim.x, aim.y, true)
    s.f.t += 25
    map.update(s, 0.1)
    const next = positions(s.bodies, s.f.t)[6]
    const after = map.project(next.x, next.y)
    close(after.x, aim.x)
    close(after.y, aim.y)
  }
  assert.ok(map.span < s.bodies[6].R * 2)
})

await test('orbit drag keeps the zoomed off-axis moon under the same point on screen', () => {
  const { map, s } = setup()
  map.rotate(42, 258)
  const point = positions(s.bodies, 0)[8]
  const before = map.project(point.x, point.y)
  frameNodes(map, s)
  map.zoom(0.00001, before.x, before.y, true)
  for (let i = 0; i < 20; i++) {
    map.rotate(27, 33)
    const q = frameNodes(map, s).find((n) => n.id === 8)
    assert.ok(q && !q.hidden)
    close(q.x, before.x)
    close(q.y, before.y)
  }
})

// Record the heading actually drawn by the map, including its end-on symbols.
function shipMarker(map: Camera, s: MapState) {
  const marker: { angle?: number; dot?: boolean; cross?: boolean } = {}
  frameNodes(map, s, {
    rotate(angle) {
      marker.angle = angle
    },
    arc(x, y) {
      if (x === 0 && y === 0) marker.dot = true
    },
    moveTo(x, y) {
      if (x < 0 && y < 0) marker.cross = true
    },
  })
  return marker
}

await test('the map follows the nose through camera drags even when flying backward', () => {
  const { map, s } = setup()
  const f = s.f
  // At the launch meridian local east is +X and local north is -Z.
  Object.assign(f, { y: f.b.R + 92000, vx: -1900, pitch: Math.PI / 2, yaw: 0.32, bank: 1.8 })
  map.focus(s, 2, 'track', true)
  const p = positions(s.bodies, f.t)[2]
  for (const [dx, dy] of [
    [0, 0],
    [103, 67],
    [92, -130],
    [324, 241],
  ]) {
    map.rotate(dx, dy)
    map.pan(32, -15)
    const center = map.project(p.x, p.y + f.y)
    const tip = map.project(p.x + Math.cos(f.yaw) * 100, p.y + f.y, -Math.sin(f.yaw) * 100)
    const expected = Math.atan2(tip.x - center.x, center.y - tip.y)
    const { angle } = shipMarker(map, s)
    assert.ok(angle !== undefined)
    close(Math.cos(angle - expected), 1)
    close(Math.sin(angle - expected), 0)
  }
  map.north()
  f.yaw = 0
  close(shipMarker(map, s).angle, Math.PI / 2)
  f.pitch = -Math.PI / 2
  close(shipMarker(map, s).angle, -Math.PI / 2)
})

await test('dragging through a head-on view shows a stable dot or cross instead of a spinning arrow', () => {
  const { map, s } = setup()
  s.f.pitch = Math.PI / 2
  map.focus(s, 2, 'object', true, 'active')
  for (const sign of [-1, 1]) {
    map.north()
    map.rotate((sign * Math.PI) / (2 * 0.0045), 0)
    for (const dx of [-2, 2, 2]) {
      map.rotate(dx, 0)
      const marker = shipMarker(map, s)
      assert.equal(marker.angle, undefined)
      assert.deepEqual(marker, sign < 0 ? { dot: true } : { cross: true })
    }
    map.rotate(sign * 160, 0)
    close(shipMarker(map, s).angle, -Math.PI / 2)
  }
})

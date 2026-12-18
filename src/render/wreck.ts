import { releasedLayer } from './released.ts'
import * as T from 'three'
import type { Flight } from '../flight/sim.ts'
import { crushDistance, coastOffset, fragmentPose, lifetime } from '../flight/wreck.ts'
import { centerHeight } from './ground-clearance.ts'
import { rocket } from './rocket.ts'
import { discard } from './resources.ts'
import { drawCanvasVehicle } from './canvas-vehicle.ts'
import { drawBurst, impactBursts, type Burst } from './impact-burst.ts'

const reduce = matchMedia('(prefers-reduced-motion: reduce)')
// Use the terminal presentation clock only if physics stopped. A landed
// survivor and a detached assembly otherwise share the flight clock.
function sample(f: Flight, height: number, elapsed?: number) {
  const w = f.wreck
  if (!w) return
  const t = f.end && elapsed != null ? elapsed : f.t - w.time
  if (t < 0 || (!f.end && t > lifetime) || (w.coast && w.coast.body !== f.b.id)) return
  const age = reduce.matches ? lifetime : Math.min(t, lifetime)
  const offset = coastOffset(f, w, age)
  const floor = centerHeight(f, height)
  const yaw = w.yaw
  const drop = crushDistance(w, age)
  const lift = w.ground && !f.end ? Math.max(0, w.height - height - drop) : 0
  const bursts: Burst[] = []
  const pieces = []
  for (const [i, p] of w.pieces.entries()) {
    const sin = Math.sin(w.pitch),
      cos = Math.cos(w.pitch)
    const along = p.center * sin
    let x = along,
      y = p.center * cos,
      pitch = w.pitch
    if (p.destroy != null) {
      if (w.ground) {
        y += (Math.abs(cos) * w.height) / 2 - floor
        if (cos > 0.5) y -= Math.min(drop, Math.max(0, p.center + w.height / 2 - p.height / 2)) * cos
      }
      if (age >= p.destroy) {
        if (age - p.destroy < 2)
          bursts.push({
            x: x * Math.cos(yaw),
            y,
            z: -x * Math.sin(yaw),
            age: age - p.destroy,
            seed: i + 1,
            radius: p.radius,
            air: w.air,
          })
        continue
      }
    } else {
      const pose = fragmentPose(w, p, age, f.b.surface)
      x = pose.x
      y = pose.y - (w.ground ? floor : 0)
      pitch = pose.pitch
    }
    pieces.push({
      i,
      x: x * Math.cos(yaw) + offset.x,
      y: y + offset.y,
      z: -x * Math.sin(yaw) + offset.z,
      pitch,
      part: p,
    })
  }
  // Leave a small static debris field even when no flight hardware survived.
  const rubble =
    f.end && w.ground && age >= w.duration
      ? {
          radius: Math.max(...w.pieces.map((p) => p.radius)),
          y: -floor,
        }
      : undefined
  return { pieces, bursts, lift, yaw, bank: w.bank, rubble }
}

function scraps(radius: number) {
  return Array.from({ length: 18 }, (_, i) => {
    const angle = i * 2.4,
      r = radius * Math.sqrt(i / 5)
    return { x: r * Math.cos(angle), z: r * Math.sin(angle), size: radius * (0.45 - i * 0.018), angle }
  })
}

function rubbleModel(radius: number) {
  const root = new T.Group()
  const bits = scraps(radius)
  const mesh = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ color: 0x433d3c, roughness: 0.9 }),
    bits.length,
  )
  const bit = new T.Object3D()
  bits.forEach(({ x, z, size, angle }, i) => {
    bit.position.set(x, 0.2 * size, z)
    bit.scale.set(size, 0.42 * size, 0.6 * size)
    bit.rotation.set(0.25, angle, 0.3)
    bit.updateMatrix()
    mesh.setMatrixAt(i, bit.matrix)
  })
  root.add(mesh)
  return root
}

// Every nearby craft contributes to the same instanced burst draw. Meshes
// are keyed by the owning root, which stays stable through network replay.
export function wreckLayer(scene: T.Scene) {
  const released = releasedLayer(scene)
  const flashes = impactBursts(scene)
  const bursts: Burst[] = []
  const cache = new Map<T.Group, { key: string; models: Map<number, T.Group> }>()
  const visible = new Set<T.Group>()
  function draw(ship: ReturnType<typeof rocket>, f: Flight | null, elapsed?: number, turn = 0) {
    if (f?.released) released.draw(ship, f, turn, bursts)
    if (!f?.wreck) return
    ship.root.visible = !f.end
    const frame = sample(f, ship.height, elapsed)
    if (!frame) return
    visible.add(ship.root)
    const key = String(f.wreck.time)
    let entry = cache.get(ship.root)
    if (!entry || entry.key !== key) {
      if (entry) for (const root of entry.models.values()) discard(root)
      entry = { key, models: new Map() }
      cache.set(ship.root, entry)
    }
    const origin =
      ship.root.parent === scene ? new T.Vector3() : (ship.root.parent?.position ?? new T.Vector3())
    const up = new T.Vector3(0, 1, 0)
    ship.root.position.y += frame.lift
    for (const root of entry.models.values()) root.visible = false
    if (frame.rubble) {
      let root = entry.models.get(-1)
      if (!root) {
        root = rubbleModel(frame.rubble.radius)
        entry.models.set(-1, root)
        scene.add(root)
      }
      root.visible = true
      root.position.set(0, frame.rubble.y, 0).add(origin)
    }
    for (const { i, x, y, z, pitch, part } of frame.pieces) {
      let root = entry.models.get(i)
      if (!root) {
        root = rocket({ nodes: part.nodes, paint: f.config.paint }).root
        entry.models.set(i, root)
        scene.add(root)
      }
      root.visible = true
      root.position.set(x, y, z).applyAxisAngle(up, turn).add(origin)
      root.rotation.set(0, frame.yaw + turn, -pitch, 'YZX')
      root.rotateY(frame.bank)
    }
    for (const b of frame.bursts) {
      const pos = new T.Vector3(b.x, b.y, b.z).applyAxisAngle(up, turn).add(origin)
      bursts.push({ ...b, x: pos.x, y: pos.y, z: pos.z })
    }
  }
  function flush() {
    for (const [owner, entry] of cache)
      if (!visible.has(owner)) {
        for (const root of entry.models.values()) discard(root)
        cache.delete(owner)
      }
    visible.clear()
    released.flush()
    flashes.draw(bursts)
    bursts.length = 0
  }
  return { draw, flush }
}

export function canvasWreck(
  g: CanvasRenderingContext2D,
  f: Flight,
  x: number,
  y: number,
  height: number,
  scale: number,
  elapsed?: number,
) {
  const frame = sample(f, height, elapsed)
  if (!f.end) drawCanvasVehicle(g, { config: f.config, f }, x, y - (frame?.lift ?? 0) * scale, height * scale)
  if (!frame) return
  g.save()
  g.translate(x, y + (height / 2 - centerHeight(f, height)) * scale)
  if (frame.rubble) {
    g.fillStyle = '#433d3c'
    for (const { x, size, angle } of scraps(frame.rubble.radius)) {
      g.beginPath()
      g.ellipse(
        x * scale,
        (-frame.rubble.y - 0.2 * size) * scale,
        size * scale,
        0.43 * size * scale,
        0.3 * Math.cos(angle),
        0,
        2 * Math.PI,
      )
      g.fill()
    }
  }
  for (const piece of frame.pieces) {
    g.save()
    g.translate(piece.x * scale, -piece.y * scale)
    g.rotate(piece.pitch)
    drawCanvasVehicle(
      g,
      { config: { nodes: piece.part.nodes, paint: f.config.paint } },
      0,
      0,
      piece.part.height * scale,
    )
    g.restore()
  }
  // Keep the newest flashes on long stacks. Canvas paints each spark separately.
  for (const b of frame.bursts.sort((a, b) => a.age - b.age).slice(0, 12)) {
    g.save()
    g.translate(b.x * scale, -b.y * scale)
    drawBurst(g, b, scale)
    g.restore()
  }
  g.restore()
}

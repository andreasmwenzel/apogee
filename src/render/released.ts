import { moduleInstances } from './module-instances.ts'
import { visibleDebris, debrisSource } from '../cooperative/debris-view.ts'
import { drawCanvasVehicle, glow } from './canvas-vehicle.ts'
import * as T from 'three'
import { measure, type Flight } from '../flight/sim.ts'
import { bareHullLimit } from '../flight/thermal.ts'
import type { Released } from '../flight/separation.ts'
import { localScale } from '../world/ground.ts'
import { rocket, RocketPiece } from './rocket.ts'
import { discard } from './resources.ts'
import { drawBurst, type Burst } from './impact-burst.ts'

function offset(f: Flight, p: Released, height: number) {
  const m = measure(f),
    x = p.x - f.x,
    y = p.y - f.y,
    z = p.z - f.z
  return {
    x: (x * m.ex + y * m.ey) * localScale,
    y: (x * m.ux + y * m.uy + z * m.uz) * localScale - height / 2,
    z: -(x * m.nx + y * m.ny + z * m.nz) * localScale,
  }
}

function burst(f: Flight, p: Released, pos: { x: number; y: number; z: number }): Burst {
  const alt = Math.hypot(p.x, p.y, p.z) - f.b.R
  return {
    x: pos.x,
    y: pos.y,
    z: pos.z,
    age: p.age - (p.hit ?? 0),
    radius: p.radius * localScale,
    seed: p.rank,
    air: f.b.H ? Math.exp((-8 * Math.max(0, alt)) / f.b.H) : 0,
  }
}

// Entry highlights stop outside the air even on a skip back into orbit.
function entryGlow(f: Flight, p: Released) {
  const onset = 600
  if (!p.temperature || p.temperature <= onset || Math.hypot(p.x, p.y, p.z) >= f.b.R + f.b.H) return 0
  return (p.temperature - onset) / (bareHullLimit - onset)
}

// Reuse the model's own materials. Remember the original lights when the skin cools.
function hotSkin(root: T.Group) {
  const finishes = new Map<T.MeshPhongMaterial | T.MeshStandardMaterial, T.Color>()
  root.traverseVisible((piece) => {
    if (!(piece instanceof RocketPiece)) return
    const m = piece.material
    if (m instanceof T.MeshPhongMaterial || m instanceof T.MeshStandardMaterial)
      finishes.set(m, m.emissive.clone().multiplyScalar(m.emissiveIntensity))
  })
  const orange = new T.Color('#ff5810')
  return (heat: number) => {
    for (const [m, base] of finishes) {
      m.emissiveIntensity = 1
      m.emissive.copy(orange).multiplyScalar(heat).add(base)
    }
  }
}

// Reconstruct once per cut, including when joining after separation.
function model(f: Flight, p: Released) {
  if (p.nodes)
    return {
      root: rocket({ nodes: p.nodes, paint: (debrisSource(p)?.design ?? f.config).paint }).root,
      flames: [],
    }
  const ship = rocket(debrisSource(p)?.design ?? f.hull ?? f.config, p.rank)
  for (const piece of ship.body.children)
    piece.visible =
      piece instanceof RocketPiece && piece.userData.rank === p.rank && piece.userData.side === p.side
  ship.body.position.set(-p.anchor.x, -p.anchor.y, -p.anchor.z)
  const flames = ship.flames.filter(
    (flame) =>
      flame.userData.radial &&
      Math.hypot(flame.position.x - p.anchor.x, flame.position.z - p.anchor.z) < p.radius * localScale,
  )
  for (const flame of flames) {
    flame.position.x -= p.anchor.x
    flame.position.y += ship.height / 2 - p.anchor.y
    flame.position.z -= p.anchor.z
  }
  return { root: ship.root, flames }
}

export function releasedLayer(scene: T.Scene) {
  const instances = moduleInstances(scene)
  const models = new Map<string, ReturnType<typeof model> & { tint?: ReturnType<typeof hotSkin> }>()
  const seen = new Set<string>()
  const up = new T.Vector3(0, 1, 0)
  function draw(ship: ReturnType<typeof rocket>, f: Flight, turn: number, bursts: Burst[]) {
    for (const p of visibleDebris(f) ?? []) {
      const source = debrisSource(p)
      const key = source
        ? 'room/' + source.id
        : [ship.root.id, p.nodes ? 'section' : 'stage', p.rank, p.side].join('/')
      const pos = new T.Vector3().copy(offset(f, p, ship.height)).applyAxisAngle(up, turn)
      if (ship.root.parent && ship.root.parent !== scene) pos.add(ship.root.parent.position)
      if (p.hit != null) {
        bursts.push(burst(f, p, pos))
        continue
      }
      if (
        source &&
        p.nodes?.length === 1 &&
        p.nodes[0].slot === 'tank' &&
        !p.force &&
        !entryGlow(f, p) &&
        p.nodes[0].sides.every((side) => side.slot === 'utility')
      ) {
        instances.put(p.nodes, source.design.paint, pos, p.yaw + turn, p.pitch, p.bank)
        continue
      }
      seen.add(key)
      let item = models.get(key)
      if (!item) {
        item = model(f, p)
        models.set(key, item)
        scene.add(item.root)
      }
      item.root.position.copy(pos)
      item.root.rotation.set(0, p.yaw + turn, -p.pitch, 'YZX')
      item.root.rotateY(p.bank)
      const heat = entryGlow(f, p)
      if (heat) item.tint ??= hotSkin(item.root)
      if (item.tint) {
        item.tint(heat)
        if (!heat) delete item.tint
      }
      for (const flame of item.flames) {
        flame.visible = p.force > 0
        flame.uniforms.clock.value = p.age * 8
        flame.uniforms.power.value = 1
        flame.uniforms.expansion.value = f.b.H ? 1 - Math.exp((-6 * Math.max(0, measure(f).alt)) / f.b.H) : 1
      }
    }
  }
  function flush() {
    instances.flush()
    for (const [key, item] of models)
      if (!seen.has(key)) {
        discard(item.root)
        models.delete(key)
      }
    seen.clear()
  }
  return { draw, flush }
}

export function canvasReleased(
  g: CanvasRenderingContext2D,
  f: Flight,
  x: number,
  y: number,
  height: number,
  unit: number,
) {
  for (const p of visibleDebris(f) ?? []) {
    const pos = offset(f, p, height)
    g.save()
    g.translate(x + unit * pos.x, y - unit * pos.y)
    if (p.hit != null) drawBurst(g, burst(f, p, pos), unit)
    else {
      g.rotate(Math.atan2(Math.sin(p.pitch) * Math.cos(p.yaw), Math.cos(p.pitch)))
      const r = p.radius * localScale * unit,
        h = p.length * localScale * unit
      if (p.nodes) {
        drawCanvasVehicle(
          g,
          { config: { nodes: p.nodes, paint: (debrisSource(p)?.design ?? f.config).paint } },
          0,
          0,
          h,
        )
      } else {
        g.fillStyle = '#e2e6e9'
        g.beginPath()
        g.roundRect(-r, -h / 2, 2 * r, h, [r, r, 0, 0])
        g.fill()
        g.fillStyle = '#334354'
        g.fillRect(-r, h * 0.32, 2 * r, h * 0.12)
        if (p.force) {
          g.fillStyle = '#ffd694'
          g.beginPath()
          g.moveTo(-r * 0.65, h / 2)
          g.lineTo(0, h / 2 + 6 * r)
          g.lineTo(r * 0.65, h / 2)
          g.fill()
        }
      }
      const heat = entryGlow(f, p)
      if (heat) {
        g.globalAlpha *= heat
        g.scale(2 * r, h)
        glow(g, 0, 0, 1, '#ff5810')
      }
    }
    g.restore()
  }
}

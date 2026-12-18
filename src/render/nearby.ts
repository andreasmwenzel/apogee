import { distantLight } from './orbital-light.ts'
import { centerHeight } from './ground-clearance.ts'
import { resolvedGeometry } from '../vehicle/resolved.ts'
import { crewOffset } from './crew-offset.ts'
import type { Companion } from '../cooperative/client.ts'
import type { OwnedTraffic } from '../map/sandbox.ts'
import type { RenderState } from './scene.ts'
import type { Measurement } from '../flight/sim.ts'
import * as T from 'three'
import type { rocket } from './rocket.ts'
import { vehicleLayer } from './vehicle-layer.ts'
import { visiblePeer, pilotLabel } from './crew-camera.ts'
import type { Flight } from '../flight/sim.ts'
import { fixedPosition } from '../flight/rotation.ts'

// Parked vessels share the active craft's local east, up and south frame.
// Cache by registry object, since taking control creates a fresh orbital seed.
export function nearbyVessels(
  scene: T.Scene,
  scale: number,
  discard: (root: T.Object3D) => void,
  camera: T.PerspectiveCamera,
  effects: (craft: ReturnType<typeof rocket>, flight: Flight) => void,
) {
  const models = new Map<string | OwnedTraffic, { root: T.Group; layer: ReturnType<typeof vehicleLayer> }>()
  const marks: { id: string; point: T.Vector3; distance: number; stale?: boolean }[] = []
  const silhouettes = new Map<string, T.Group>()
  const beacons = new Map<string, T.Sprite>()
  const texture = document.createElement('canvas')
  texture.width = texture.height = 32
  const ctx = texture.getContext('2d')
  if (ctx) {
    const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
    glow.addColorStop(0, 'white')
    glow.addColorStop(0.16, '#ffffffee')
    glow.addColorStop(0.45, '#ffebbd44')
    glow.addColorStop(1, '#ffebbd00')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 32, 32)
  }
  const glowMap = new T.CanvasTexture(texture)
  function labels(s: RenderState, h: number) {
    for (const { id, point, distance, stale } of marks) {
      const light = beacons.get(id)
      if (light?.visible)
        light.scale.setScalar(Math.max(6, (light.position.distanceTo(camera.position) * 6) / h))
      if (!s.shared?.tags) continue
      point.project(camera)
      if (Math.abs(point.z) <= 1)
        pilotLabel(id, (point.x + 1) / 2, (1 - point.y) / 2 - 10 / h, distance, stale)
    }
  }
  function update(s: RenderState, m: Measurement | undefined, height: number) {
    marks.length = 0
    for (const craft of silhouettes.values()) craft.visible = false
    for (const beacon of beacons.values()) beacon.visible = false
    if (!s.owned?.length && !s.companions?.length && !models.size) return
    const f = s.f
    const world = f?.b ?? s.bodies[s.site]
    const close = []
    if (s.view !== 'build')
      for (const object of s.companions?.length ? [...(s.owned ?? []), ...s.companions] : (s.owned ?? [])) {
        if (object.b !== world || ['impact', 'suspended'].includes(object.mode)) continue
        if (!f && object.mode !== 'surface' && object.mode !== 'shared') continue
        const flight = object.at(f?.t ?? 0)
        let offset
        if (object.mode === 'shared') {
          offset = new T.Vector3().copy(crewOffset(object, f, s.shared?.pad ?? 1))
          const distance = offset.length()
          if (distance > 90000 || (f && !object.pad && !visiblePeer(f, flight))) continue
          if (distance > 1000 && distance <= 2000) {
            let shape = silhouettes.get(object.id)
            if (!shape) {
              shape = new T.Group()
              const shell = new T.MeshStandardMaterial({ color: 0xe0e6ef })
              const tube = new T.Mesh(new T.CylinderGeometry(0.066, 0.066, 0.8, 8), shell)
              tube.position.y = -0.1
              const tip = new T.Mesh(new T.ConeGeometry(0.066, 0.2, 8), shell)
              tip.position.y = 0.4
              const jet = new T.Mesh(
                new T.ConeGeometry(0.05, 0.3, 8),
                new T.MeshBasicMaterial({ color: 0xffdea2 }),
              )
              jet.rotation.z = Math.PI
              jet.position.y = -0.65
              shape.add(tube, tip, jet)
              silhouettes.set(object.id, shape)
              scene.add(shape)
            }
            const length = resolvedGeometry(
              flight.hull ?? flight.config,
              flight.capsule ? 0 : flight.stages.length,
            ).height
            shape.visible = true
            shape.children[2].visible = !!flight.thrust
            shape.scale.setScalar(length)
            shape.position.copy(offset).multiplyScalar(scale)
            shape.position.y += centerHeight(flight, length) - height / 2
            shape.rotation.set(0, flight.yaw, -flight.pitch, 'YZX')
            marks.push({ id: object.id, point: shape.position.clone(), distance, stale: object.stale })
            continue
          }
          if (distance > 2000) {
            let beacon = beacons.get(object.id)
            if (!beacon) {
              beacon = new T.Sprite(
                new T.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, fog: false }),
              )
              beacons.set(object.id, beacon)
              scene.add(beacon)
            }
            beacon.position.copy(offset).multiplyScalar(scale)
            beacon.material.opacity = f ? distantLight(f, flight) : 1
            beacon.visible = beacon.material.opacity > 0
            beacon.material.color.set(flight.thrust ? 0xffdf94 : 0xc6e6ff)
            marks.push({ id: object.id, point: beacon.position.clone(), distance, stale: object.stale })
            continue
          }
        } else if (object.mode === 'surface') {
          const p = fixedPosition(flight)
          const q = f ? fixedPosition(f) : { x: 0, y: world.R, z: 0 }
          const dx = p.x - q.x,
            dy = p.y - q.y,
            dz = p.z - q.z
          if (Math.hypot(dx, dy, dz) > 2000) continue
          const lon = Math.atan2(q.x, q.y)
          const lat = Math.atan2(q.z, Math.hypot(q.x, q.y))
          const radial = dx * Math.sin(lon) + dy * Math.cos(lon)
          offset = new T.Vector3(
            dx * Math.cos(lon) - dy * Math.sin(lon),
            radial * Math.cos(lat) + dz * Math.sin(lat),
            dz * Math.cos(lat) - radial * Math.sin(lat),
          )
        } else {
          if (!f || !m) continue
          const dx = flight.x - f.x,
            dy = flight.y - f.y,
            dz = flight.z - f.z
          if (Math.hypot(dx, dy, dz) > 2000) continue
          offset = new T.Vector3(
            dx * m.ex + dy * m.ey,
            dx * m.ux + dy * m.uy + dz * m.uz,
            -dx * m.nx - dy * m.ny - dz * m.nz,
          )
        }
        const distance = offset.length()
        // Two snapshots at the same berth or pad should not z-fight.
        if (object.mode !== 'shared' && distance < 6) continue
        close.push({ object, flight, offset, distance })
      }
    close.sort(
      (a, b) =>
        Number(b.object.mode === 'shared') - Number(a.object.mode === 'shared') || a.distance - b.distance,
    )
    const visible = close.slice(0, s.shared ? 7 : 6)
    const key = (o: OwnedTraffic | Companion) =>
      o.mode === 'shared' ? (o.vessel === undefined ? o.id : 'ship-' + o.vessel) : o
    for (const [id, craft] of models) {
      if (!visible.some((item) => key(item.object) === id)) {
        discard(craft.root)
        models.delete(id)
      }
    }
    for (const { object, flight, offset, distance } of visible) {
      const id = key(object)
      let entry = models.get(id)
      if (!entry) {
        const root = new T.Group()
        entry = { root, layer: vehicleLayer(root, camera, discard) }
        scene.add(root)
        models.set(id, entry)
      }
      const { root, layer } = entry
      const craft = layer.model({ config: flight.config, f: flight })
      root.position.copy(offset).multiplyScalar(scale)
      if (flight.landed || object.mode === 'shared')
        root.position.y += centerHeight(flight, craft.height) - height / 2
      craft.root.rotation.set(0, flight.yaw || 0, -(flight.pitch || 0), 'YZX')
      craft.root.rotateY(flight.bank || 0)
      if (object.mode === 'shared') {
        marks.push({
          id: object.id,
          point: root.position.clone().add(new T.Vector3(0, craft.height * 0.54, 0)),
          distance,
          stale: object.stale,
        })
        effects(craft, flight)
      }
    }
    if (f?.orbit) return visible.find((item) => item.object.mode === 'coast' && item.distance <= 100)
  }
  return { update, labels }
}

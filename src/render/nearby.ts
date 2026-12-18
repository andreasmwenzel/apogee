import { crewOffset } from './crew-offset.ts'
import type { Companion } from '../cooperative/client.ts'
import type { OwnedTraffic } from '../map/sandbox.ts'
import type { RenderState } from './scene.ts'
import type { Measurement } from '../flight/sim.ts'
import * as T from 'three'
import { rocket } from './rocket.ts'
import { legs } from './hardware.ts'
import { fixedPosition } from '../flight/rotation.ts'

// Parked vessels share the active craft's local east, up and south frame.
// Cache by registry object, since taking control creates a fresh orbital seed.
export function nearbyVessels(scene: T.Scene, scale: number, discard: (root: T.Object3D) => void) {
  const models = new Map<OwnedTraffic | Companion, ReturnType<typeof rocket>>()
  return function update(s: RenderState, m: Measurement | undefined, height: number) {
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
          if (offset.length() > 2000) continue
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
        if (distance < 6) continue
        close.push({ object, flight, offset, distance })
      }
    close.sort((a, b) => a.distance - b.distance)
    const visible = close.slice(0, s.shared ? 7 : 6)
    for (const [object, craft] of models) {
      if (!visible.some((item) => item.object === object)) {
        discard(craft.root)
        models.delete(object)
      }
    }
    for (const { object, flight, offset } of visible) {
      let craft = models.get(object)
      if (!craft) {
        craft = rocket(flight.hull ?? flight.config, flight.capsule ? 0 : flight.stages.length)
        if (flight.gear) craft.models.create(legs, craft.body)
        for (const flame of craft.flames) flame.visible = false
        craft.body.children.forEach((o) => (o.castShadow = o instanceof T.Mesh))
        models.set(object, craft)
        scene.add(craft.root)
      }
      if (object.mode === 'shared') for (const flame of craft.flames) flame.visible = !!flight.thrust
      craft.root.position.copy(offset).multiplyScalar(scale)
      if (flight.landed || object.mode === 'shared') craft.root.position.y += (craft.height - height) / 2
      craft.root.rotation.set(0, flight.yaw || 0, -(flight.pitch || 0), 'YZX')
      craft.root.rotateY(flight.bank || 0)
    }
    if (f?.orbit) return visible.find((item) => item.object.mode === 'coast' && item.distance <= 100)
  }
}

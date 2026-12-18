import { required } from '../required.ts'
import type { PickResult } from '../vehicle/attachment.ts'
import type { RenderState } from './scene.ts'
import type { Flight } from '../flight/sim.ts'
import * as T from 'three'
import { mountHeight, radial, radialBody } from '../vehicle/assembly.ts'
import { rocket, RocketPiece } from './rocket.ts'
import { legs } from './hardware.ts'
import { groundPoint } from '../world/ground.ts'
import { localElevation } from '../world/surface.ts'
import { clamp } from '../flight/orbital-math.ts'

type Craft = ReturnType<typeof rocket> & { count: number }
// Assembly, flight and picking use the same mesh. The scene requests the model
// before framing the camera so a stage change affects framing in the same tick.
export function vehicleLayer(
  scene: T.Object3D,
  camera: T.PerspectiveCamera,
  discard: (root: T.Object3D) => void,
) {
  let ship: Craft | undefined, key: string
  function deployLegs(f: Flight, ship: Craft) {
    if (f.landed) {
      const { lon, lat } = groundPoint(f)
      const ground = localElevation(f.b, lon, lat, 0, 0)
      const c = Math.cos(f.yaw + f.bank),
        sn = Math.sin(f.yaw + f.bank)
      ship.models.create(
        legs,
        ship.body,
        (x, z) => localElevation(f.b, lon, lat, x * c + z * sn, z * c - x * sn) - ground,
      )
    } else ship.models.create(legs, ship.body)
  }
  const ray = new T.Raycaster()
  function model(s: Pick<RenderState, 'config' | 'f'>) {
    const count = s.f?.fieldTrip ? Infinity : s.f?.capsule ? 0 : (s.f?.stages.length ?? Infinity)
    const config = s.f?.hull ?? s.config
    const id = JSON.stringify([
      config,
      count,
      !!s.f?.gear,
      s.f?.landed && !s.f.fieldTrip ? s.f.touchdown : null,
    ])
    if (!ship || id !== key) {
      if (ship) discard(ship.root)
      ship = { ...rocket(config, count), count }
      if (s.f?.gear) deployLegs(s.f, ship)
      ship.body.children.forEach((o) => (o.castShadow = o instanceof T.Mesh))
      scene.add(ship.root)
      key = id
    }
    return ship
  }
  function pick(x: number, y: number, W: number, H: number): PickResult | undefined {
    if (!ship) return
    ray.setFromCamera(new T.Vector2((x / W) * 2 - 1, 1 - (y / H) * 2), camera)
    const hit = ray.intersectObjects(ship.body.children, false).find((h) => h.object.visible)
    if (!(hit?.object instanceof RocketPiece)) return
    const local = ship.body.worldToLocal(hit.point)
    const { node, slot, sideIndex, branchEngine } = hit.object.userData
    if (node == null) return
    const row = ship.layout.rows[node]
    const m = sideIndex == null ? undefined : row.n.sides[sideIndex]
    const axis = hit.object.userData.side
    if (axis != null && m && radial(m) && row.p.slot === 'tank' && !branchEngine) {
      const body = radialBody(row.p, row.base, m)
      const x = local.x - body.distance * Math.sin(axis)
      const z = local.z - body.distance * Math.cos(axis)
      return {
        node,
        slot: m.slot,
        sideIndex,
        angle: Math.atan2(x, z) - axis,
        at: clamp((local.y - body.start) / body.length, 0.06, 0.94),
      }
    }
    return {
      node,
      slot,
      sideIndex,
      branchEngine: !!branchEngine,
      angle: Math.atan2(local.x, local.z),
      at:
        row && 'length' in row.p && row.p.length
          ? clamp((local.y - row.base - mountHeight(row.p, 0)) / row.p.length, 0.06, 0.94)
          : 0.5,
    }
  }
  function project(a: [number, number, number], W: number, H: number) {
    if (!ship) return
    const p = ship.body.localToWorld(new T.Vector3(...a)).project(camera)
    return { x: ((p.x + 1) * W) / 2, y: ((1 - p.y) * H) / 2 }
  }
  return {
    model,
    pick,
    project,
    get current() {
      return required(ship)
    },
  }
}

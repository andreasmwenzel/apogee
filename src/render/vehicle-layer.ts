import { required } from '../required.ts'
import type { PickResult } from '../vehicle/attachment.ts'
import type { RenderState } from './scene.ts'
import type { Flight } from '../flight/sim.ts'
import * as T from 'three'
import { mountHeight } from '../vehicle/assembly.ts'
import { rocket, RocketPiece } from './rocket.ts'
import { legs } from './hardware.ts'
import { fixedPosition } from '../flight/rotation.ts'
import { elevation as groundLevel } from '../world/surface.ts'
import { clamp } from '../flight/orbital-math.ts'

type Craft = ReturnType<typeof rocket> & { count: number }
interface Debris {
  group: T.Group
  side: number
  depth: number
  t: number
  q: T.Quaternion
}

// Assembly, flight and picking use the same mesh. The scene requests the model
// before framing the camera so a stage change affects framing in the same tick.
export function vehicleLayer(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  localScale: number,
  discard: (root: T.Object3D) => void,
) {
  let ship: Craft | undefined,
    key: string,
    debris: Debris[] = [],
    lastFlight: Flight | null,
    lastLifted = false,
    lastTime = 0
  function separate(old: Craft, t: number) {
    const angles = new Set<number | undefined>(
      old.body.children
        .filter((piece) => piece instanceof RocketPiece)
        .filter((piece) => piece.userData.rank === old.count)
        .map((piece) => piece.userData.side),
    )
    for (const angle of angles) {
      const side = angle == null ? 0 : Math.sin(angle),
        depth = angle == null ? 0 : Math.cos(angle)
      const group = new T.Group()
      group.quaternion.copy(old.root.quaternion)
      // Adding a child to the debris group removes it from the original array.
      for (const piece of old.body.children.slice()) {
        if (
          !(piece instanceof RocketPiece) ||
          piece.userData.rank !== old.count ||
          piece.userData.side !== angle
        )
          continue
        piece.material = piece.material.clone()
        if ('map' in piece.material && piece.material.map instanceof T.Texture)
          piece.material.map = piece.material.map.clone()
        piece.position.y -= old.height / 2
        group.add(piece)
      }
      debris.push({ group, side, depth, t, q: group.quaternion.clone() })
      scene.add(group)
    }
  }
  function deployLegs(f: Flight, ship: Craft) {
    if (f.landed) {
      const p = fixedPosition(f),
        r = Math.hypot(p.x, p.y, p.z),
        lon = Math.atan2(p.x, p.y),
        lat = Math.asin(p.z / r)
      const c = Math.cos(f.yaw + f.bank),
        sn = Math.sin(f.yaw + f.bank)
      const unit = f.b.R * localScale
      ship.models.create(
        legs,
        ship.body,
        (x, z) =>
          localScale *
          (groundLevel(
            f.b,
            lon + (x * c + z * sn) / (unit * Math.max(0.02, Math.cos(lat))),
            lat + (z * c - x * sn) / unit,
          ) -
            r +
            f.b.R),
      )
    } else ship.models.create(legs, ship.body)
  }
  const ray = new T.Raycaster()
  function model(s: RenderState) {
    const count = s.f?.fieldTrip ? Infinity : s.f?.capsule ? 0 : (s.f?.stages.length ?? Infinity)
    const config = s.f?.hull ?? s.config
    const id = JSON.stringify([
      config,
      count,
      !!s.f?.gear,
      s.f?.landed && !s.f.fieldTrip ? s.f.touchdown : null,
    ])
    if (!ship || id !== key) {
      if (ship) {
        if (
          s.f &&
          !s.f.landed &&
          s.f === lastFlight &&
          s.f.t - lastTime < 5 &&
          count === ship.count - 1 &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          separate(ship, s.f.t)
        }
        discard(ship.root)
      }
      ship = { ...rocket(config, count), count }
      if (s.f?.gear) deployLegs(s.f, ship)
      ship.body.children.forEach((o) => (o.castShadow = o instanceof T.Mesh))
      scene.add(ship.root)
      key = id
    }
    const source = s.view === 'build' ? s.dragSource : undefined
    if (source || lastLifted) {
      for (const mesh of ship.body.children) {
        if (!(mesh instanceof RocketPiece)) continue
        const { node, sideIndex, branchEngine } = mesh.userData
        mesh.visible = !(
          source?.i != null &&
          (source.j == null
            ? node != null && node >= source.i
            : source.i === node && source.j === sideIndex && (!source.engine || branchEngine))
        )
      }
      lastLifted = !!source
    }
    lastFlight = s.f
    lastTime = s.f?.t ?? 0
    return ship
  }
  function updateDebris(f: Flight | null) {
    debris = debris.filter(({ group, t, side, depth, q }) => {
      const age = f ? f.t - t : 99
      if (age > 5 || age < 0) {
        discard(group)
        return false
      }
      group.position.set(age * side * 2, -age * (2 + age * 1.8), age * depth * 2).applyQuaternion(q)
      group.quaternion.copy(q)
      group.rotateZ(side * age * 0.19)
      group.rotateX(age * 0.15)
      return true
    })
  }
  function pick(x: number, y: number, W: number, H: number): PickResult | undefined {
    if (!ship) return
    ray.setFromCamera(new T.Vector2((x / W) * 2 - 1, 1 - (y / H) * 2), camera)
    const hit = ray.intersectObject(ship.body, true).find((h) => h.object.visible)
    if (!(hit?.object instanceof RocketPiece)) return
    const local = ship.body.worldToLocal(hit.point)
    const { node, slot, sideIndex, branchEngine } = hit.object.userData
    if (node == null) return
    const row = ship.layout.rows[node]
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
    updateDebris,
    get current() {
      return required(ship)
    },
  }
}

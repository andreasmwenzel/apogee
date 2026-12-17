import * as T from 'three'
import type { DragSource, Loose } from '../vehicle/loose.ts'
import type { Point } from '../map/types.ts'
import { required } from '../required.ts'
import { figure, type Bay, type LooseFigure } from './loose-parts.ts'
import { rocket, RocketPiece } from './rocket.ts'
import { discard } from './resources.ts'

type Ship = ReturnType<typeof rocket>

function belongsToSection(piece: RocketPiece, source: DragSource) {
  const { node, sideIndex, branchEngine } = piece.userData
  if (source.i == null || node == null) return false
  if (source.j == null) return node >= source.i
  return node === source.i && sideIndex === source.j && (!source.engine || branchEngine)
}

// Borrow the existing meshes for the duration of a gesture. Their transforms
// stay in body coordinates, so putting them back requires no inverse rotation.
function liftSection(body: T.Group, source: DragSource) {
  const group = new T.Group()
  for (const piece of body.children.slice()) {
    if (piece instanceof RocketPiece && belongsToSection(piece, source)) group.add(piece)
  }
  body.add(group)
  return {
    group,
    release() {
      for (const piece of group.children.slice()) body.add(piece)
      group.removeFromParent()
    },
  }
}

export function assemblyBay(scene: T.Scene, camera: T.PerspectiveCamera, current: () => Ship) {
  const parked = new Map<Loose, { root: T.Group; figure: LooseFigure }>()
  const ray = new T.Raycaster()
  let width: number, height: number
  function screen(position: T.Vector3) {
    const p = position.clone().project(camera)
    return { x: ((1 + p.x) * width) / 2, y: ((1 - p.y) * height) / 2, z: p.z }
  }
  function world(p: Point, depth: number) {
    return new T.Vector3((2 * p.x) / width - 1, 1 - (2 * p.y) / height, depth).unproject(camera)
  }
  function model({ config, cx, cy }: ReturnType<typeof figure>) {
    const { root, body } = rocket(config)
    body.position.set(-cx, -cy, 0)
    scene.add(root)
    return root
  }
  function update(bay: Bay | undefined, w: number, h: number) {
    const figures = bay?.figures ?? []
    width = w
    height = h
    if (!parked.size && !figures.length) return
    const present = new Set(figures.map((f) => f.item))
    for (const [item, entry] of parked) {
      if (!present.has(item) || entry.figure.config.paint !== bay?.config.paint) {
        discard(entry.root)
        parked.delete(item)
      }
    }
    if (!bay || !figures.length) return
    const { left, top, width: span, height: rise } = bay.space
    const depth = new T.Vector3().project(camera).z
    for (const f of figures) {
      const root = parked.get(f.item)?.root ?? model(f)
      parked.set(f.item, { root, figure: f })
      const position = f.item.position
      if (position) root.position.copy(position)
      const { x, y, z } = screen(root.position)
      if (!position || !(Math.abs(z) < 1 && x >= left && x <= left + span && y >= top && y <= top + rise))
        root.position.copy(world(f, depth))
      if (f.config.sideOnly) root.quaternion.copy(camera.quaternion)
    }
  }

  function pick(p: Point) {
    if (!parked.size) return
    ray.setFromCamera(new T.Vector2((2 * p.x) / width - 1, 1 - (2 * p.y) / height), camera)
    let nearest = ray.intersectObject(current().body)[0]?.distance ?? Infinity
    let result: LooseFigure | undefined
    for (const { root, figure } of parked.values()) {
      const hit = ray.intersectObject(root).find((h) => h.object instanceof RocketPiece)
      if (hit && hit.distance < nearest) {
        result = figure
        nearest = hit.distance
      }
    }
    return result
  }

  function grab(
    item: Pick<Loose, 'node' | 'tail'>,
    paint: number,
    source: DragSource | undefined,
    pointer?: Point,
  ) {
    const ship = current()
    const shape = figure(item, paint)
    const section = source?.i != null ? liftSection(ship.body, source) : null
    const parkedModel = source?.loose && required(parked.get(source.loose))
    const group = section?.group ?? parkedModel?.root ?? model(shape)
    if (source?.loose) parked.delete(source.loose)
    if (!section && shape.config.sideOnly) group.quaternion.copy(camera.quaternion)
    const start = group.position.clone()
    const row = source?.i != null && source.j == null ? ship.layout.rows[source.i] : undefined
    const center = row
      ? ship.body.localToWorld(new T.Vector3(0, row.top / 2, 0))
      : group.getWorldPosition(new T.Vector3())
    // A catalogue part follows by its mating end. On pickup, keep the
    // exact surface point under the cursor even when looking down the stack.
    const end = center.clone()
    if (item.node.sides) {
      const half = row ? row.top / 2 : shape.cy
      end.y += item.node.slot === 'pod' ? -half : half
    }
    let hit: T.Intersection | undefined
    if (pointer) {
      group.updateWorldMatrix(true, true)
      ray.setFromCamera(new T.Vector2((2 * pointer.x) / width - 1, 1 - (2 * pointer.y) / height), camera)
      hit = ray.intersectObject(group).find((h) => h.object instanceof RocketPiece)
    }
    if (section && source?.engine) {
      // Use the plate on the exact symmetry copy the player grabbed. The
      // assembly list has no pointer on the model, so use the first copy.
      const motor = hit?.object ?? group.children[0]
      if (motor instanceof RocketPiece && motor.userData.engineJoint)
        end.copy(ship.body.localToWorld(motor.userData.engineJoint.clone()))
    }
    const anchor = hit?.point ?? (ship.layout.rows.length && item.node.sides ? end : center)
    const depth = anchor.clone().project(camera).z
    const origin = screen(new T.Vector3())
    return {
      move(p: Point) {
        // A constant projected depth is a plane parallel to the camera.
        const delta = world(p, depth).sub(anchor)
        group.position.copy(start).add(delta)
        const offset = screen(delta)
        const position = (section && !row ? anchor : center).clone().add(delta)
        return {
          center: screen(position),
          position: { x: position.x, y: position.y, z: position.z },
          tip: screen(end.clone().add(delta)),
          offset: { x: offset.x - origin.x, y: offset.y - origin.y },
        }
      },
      snap(y: number) {
        const joint = ship.body.localToWorld(new T.Vector3(0, y, 0))
        group.position.copy(start).add(joint.sub(end))
      },
      release() {
        if (section) section.release()
        else if (parkedModel) {
          group.position.copy(start)
          parked.set(parkedModel.figure.item, parkedModel)
        } else discard(group)
      },
    }
  }
  return { update, pick, grab }
}

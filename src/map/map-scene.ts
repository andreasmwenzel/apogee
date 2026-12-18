import type { MapRenderer } from './types.ts'
import type { MapKey } from './sandbox.ts'
import { globes } from '../render/globes.ts'
import * as T from 'three'
import { random } from '../render/worlds.ts'
import { tau } from '../flight/sim.ts'

// The map and flight share one WebGL context but have separate cameras and
// scenes. Only text, selection brackets and navigation symbols use screen space.
export function systemScene(renderer: T.WebGLRenderer, terra: HTMLImageElement): MapRenderer {
  const scene = new T.Scene(),
    worlds = globes(scene, terra),
    rings = new Map<MapKey, T.Line<T.BufferGeometry, T.LineBasicMaterial>>()
  const arcs = new Map<MapKey, T.BufferGeometry>()
  const circle = new T.BufferGeometry().setFromPoints(
    Array.from({ length: 513 }, (_, i) => {
      const a = (i * tau) / 512
      return new T.Vector3(Math.cos(a), Math.sin(a), 0)
    }),
  )
  const rng = random(517)
  const field = new T.Points(
    new T.BufferGeometry().setFromPoints(
      Array.from({ length: 15500 }, () =>
        new T.Vector3().setFromSphericalCoords(100, Math.acos(2 * rng() - 1), rng() * tau),
      ),
    ),
    new T.PointsMaterial({
      color: 0xadcaf4,
      size: 1.3,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  )
  scene.add(field)

  function track(color: number, dashed: boolean) {
    const line = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color }))
    const coords = new T.BufferAttribute(new Float32Array(960 * 6), 3).setUsage(T.DynamicDrawUsage)
    line.geometry.setAttribute('position', coords)
    line.frustumCulled = false
    scene.add(line)

    return (trajectory: (T.Vector3 | null)[]) => {
      let count = 0,
        previous
      for (let i = 0; i < trajectory.length; i++) {
        const point = trajectory[i]
        if (previous && point && (!dashed || i % 10 < 6)) {
          coords.setXYZ(count++, previous.x, previous.y, previous.z)
          coords.setXYZ(count++, point.x, point.y, point.z)
        }
        previous = point
      }
      coords.needsUpdate = true
      line.geometry.setDrawRange(0, count)
      line.visible = count > 0
    }
  }
  const current = track(0x65eeff, false),
    planned = track(0xffcb61, true)

  return function render(g, camera, bodies, orbits, trajectory, preview, w, h, t, s, points) {
    worlds.hide()
    for (const ring of rings.values()) ring.visible = false
    for (const { body, center, radius, r } of bodies) {
      const mesh = worlds.show(body, r, s, t, points)
      const u = mesh.material.uniforms
      u.grid.value = !!s.grid && body.id === s.selected && r > 65
      mesh.position.copy(center)
      mesh.scale.setScalar(radius)
      // Project far geometry onto a shell inside the depth buffer.
      // Scaling both the eye vector and radius leaves the angular disc exact.
      const range = center.distanceTo(camera.position)
      if (range > 36) {
        const k = (36 + 26 * (1 - 36 / range)) / range
        mesh.position.lerpVectors(camera.position, center, k)
        mesh.scale.multiplyScalar(k)
      }
    }
    // Reuse a bounded pool of lines as pilots arrive and leave.
    let pilotIndex = 0
    for (const { id, center, radius, arc, selected, traffic } of orbits) {
      const pilot = traffic === 'pilot'
      const key = pilot ? 'live:' + pilotIndex++ : traffic === 'debris' ? 'selected-debris' : id
      let ring = rings.get(key)
      if (!ring) {
        ring = new T.Line(circle, new T.LineBasicMaterial({ transparent: true, depthWrite: false }))
        rings.set(key, ring)
        scene.add(ring)
      }
      ring.visible = true
      if (arc) {
        let geometry = arcs.get(key)
        if (!geometry) {
          geometry = new T.BufferGeometry()
          arcs.set(key, geometry)
        }
        geometry.setFromPoints(arc)
        geometry.computeBoundingSphere()
        ring.geometry = geometry
        ring.position.set(0, 0, 0)
        ring.scale.setScalar(1)
      } else if (center && radius !== undefined) {
        ring.geometry = circle
        ring.position.copy(center)
        ring.scale.setScalar(radius)
      }
      if (pilot) {
        ring.material.color.setHex(0x53ffad)
        ring.material.opacity = selected ? 1 : 0.68
      } else {
        ring.material.color.setHex(
          traffic ? (selected ? 0x80ffdf : 0x71c9cb) : selected ? 0xffcf8a : 0x9bbeeb,
        )
        ring.material.opacity = selected ? 0.77 : traffic ? 0.21 : 0.37
      }
    }
    current(trajectory)
    planned(preview)
    field.visible = s.showStars !== false
    field.position.copy(camera.position)
    renderer.render(scene, camera)
    g.drawImage(renderer.domElement, 0, 0, w, h)
  }
}

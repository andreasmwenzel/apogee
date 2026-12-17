import { MathUtils, PerspectiveCamera, Vector3, WebGLRenderer } from 'three'
import { systemScene } from '../../../src/map/map-scene.ts'
import { softwareMap } from '../../../src/map/software-map.ts'
import type { BodyMarker, Orbit } from '../../../src/map/types.ts'
import { halo, terra } from '../../../src/render/worlds.ts'
import { positions } from '../../../src/world/ephemeris.ts'
import { system, type Body } from '../../../src/world/system.ts'

const bodies = system()
export const mapLabel = 'System map · ' + bodies.map((body) => body.name).join(', ')
const elevation = MathUtils.degToRad(16)
const azimuth = MathUtils.degToRad(155)
const distance = 3.6

export function layout(time: number, w: number, h: number) {
  const points = positions(bodies, time)
  const span = Math.min(w * 0.426, h * 1.32)
  const focal = distance * span
  const camera = new PerspectiveCamera(2 * MathUtils.radToDeg(Math.atan(h / (2 * focal))), w / h, 0.015, 180)
  camera.up.set(0, 0, 1)
  const horizontal = distance * Math.cos(elevation)
  camera.position.set(
    horizontal * Math.sin(azimuth),
    -horizontal * Math.cos(azimuth),
    distance * Math.sin(elevation),
  )
  camera.lookAt(0, 0, 0)
  // Center the projected outer orbit. Perspective makes its near side larger.
  const near = (focal * Math.sin(elevation)) / (distance - Math.cos(elevation))
  const far = (focal * Math.sin(elevation)) / (distance + Math.cos(elevation))
  camera.setViewOffset(w, h, 0, (near - far) / 2, w, h)
  camera.updateMatrixWorld()

  const nodes: BodyMarker[] = []
  const orbits: Orbit[] = []
  function place(body: Body, center: Vector3, radius: number) {
    const projected = center.clone().project(camera)
    const depth = -center.clone().applyMatrix4(camera.matrixWorldInverse).z
    const scale = focal / depth
    nodes.push({
      id: body.id,
      body,
      center,
      radius,
      depth,
      scale,
      r: radius * scale,
      x: ((1 + projected.x) * w) / 2,
      y: ((1 - projected.y) * h) / 2,
    })
    // Keep each flight bearing relative to its parent. Expand the distances
    // for the picker only, leaving the real positions intact for lighting.
    const children = body.children.toSorted((a, b) => a.D - b.D)
    const largest = Math.max(...children.map((child) => child.R))
    children.forEach((child, i) => {
      const planet = body.parent === null
      const orbit = planet ? (i + 1) / children.length : radius + 0.036 + i * 0.031
      const size = Math.sqrt(child.R / largest)
      const direction = new Vector3().subVectors(points[child.id], points[body.id]).normalize()
      orbits.push({ id: child.id, center, radius: orbit, selected: false })
      place(
        child,
        center.clone().addScaledVector(direction, orbit),
        planet ? 0.027 + 0.031 * size : 0.006 + 0.006 * size,
      )
    })
  }
  place(bodies[0], new Vector3(), 0.069)
  nodes.sort((a, b) => a.depth - b.depth)
  return { camera, nodes, orbits, points }
}

export function systemMap(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')
  if (!g) throw Error('Missing map canvas')
  const gl = document.createElement('canvas').getContext('webgl2', { alpha: true, antialias: true })
  const renderer = gl && new WebGLRenderer({ canvas: gl.canvas, context: gl, alpha: true, antialias: true })
  const render = renderer && terra ? systemScene(renderer, terra) : softwareMap
  return {
    draw(time: number) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      const ratio = Math.min(devicePixelRatio, 2)
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
      g.scale(ratio, ratio)
      renderer?.setSize(w * Math.min(ratio, 1.25), h * Math.min(ratio, 1.25), false)
      const { camera, nodes, orbits, points } = layout(time, w, h)
      for (const { body, x, y, r } of nodes) {
        if (renderer && (!body.id || body.H)) halo(g, body, x, y, r)
      }
      // The page's sky already has stars above the planetary horizon.
      render(g, camera, nodes, orbits, [], [], w, h, time, { bodies, selected: -1, showStars: false }, points)
    },
    dispose() {
      renderer?.dispose()
      renderer?.forceContextLoss()
    },
  }
}

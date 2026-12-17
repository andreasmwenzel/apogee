import * as T from 'three'
import { defaults, systemPaint } from '../../../src/vehicle/catalog.ts'
import { rocket } from '../../../src/render/rocket.ts'
import { discard } from '../../../src/render/resources.ts'
import { drawCanvasVehicle } from '../../../src/render/canvas-vehicle.ts'
import type { SystemColor } from '../../../src/hosted/api.ts'

// The display vehicle never enters a workshop or reads a player's craft.
const unpainted = 7

export function preview(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  const renderer = gl && new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  const flat = !renderer && canvas.getContext('2d')
  if (!flat && !renderer) throw Error('No rocket renderer')
  const camera = new T.PerspectiveCamera(32, 1, 0.1, 150)
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xfff4e4, 2.5)
  sun.position.set(5, 4, 6)
  const rim = new T.DirectionalLight(0xb0dcff, 2.2)
  rim.position.set(-4, 1, -4)
  scene.add(sun, rim, new T.HemisphereLight(0xe1efff, 0x92a2c1, 1.35))
  let model: ReturnType<typeof rocket> | undefined
  let lastPaint: number | undefined
  function draw(color: SystemColor | null, yaw: number, tilt: number, zoom: number) {
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    const w = Math.round(canvas.clientWidth * pixelRatio)
    const h = Math.round(canvas.clientHeight * pixelRatio)
    if (!w || !h) return
    const config = { ...defaults, paint: color ? systemPaint[color] : unpainted }
    if (flat) {
      canvas.width = w
      canvas.height = h
      // The side view tilts in the plane of the canvas. Fit the rotated silhouette.
      flat.translate(w / 2, h / 2)
      flat.rotate(tilt)
      const width = Math.abs(Math.sin(tilt)) + 0.45 * Math.cos(tilt)
      const height = Math.min(h, w / width) * 0.9 * zoom
      drawCanvasVehicle(flat, { config, camera: { azimuth: -yaw } }, 0, 0, height)
      return
    }
    if (!model || lastPaint !== config.paint) {
      if (model) discard(model.root)
      model = rocket(config)
      scene.add(model.root)
      lastPaint = config.paint
    }
    if (canvas.width !== w || canvas.height !== h) renderer?.setSize(w, h, false)
    camera.aspect = w / h
    camera.position.z = 2 * model.height
    camera.zoom = zoom * Math.min(1, 2.1 * camera.aspect)
    camera.updateProjectionMatrix()
    model.root.rotation.set(tilt, yaw, 0)
    renderer?.render(scene, camera)
  }
  return {
    draw,
    dispose() {
      if (model) discard(model.root)
      renderer?.dispose()
    },
  }
}

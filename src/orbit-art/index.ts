import type { Paint } from '../render/palette.ts'
import { discard } from '../render/resources.ts'
import * as T from 'three'
import { ship } from './ship.ts'
import { horizon } from './horizon.ts'
import { fallback } from './fallback.ts'

export function createBackdrop(paint: Paint, canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!context) return fallback(paint, canvas)
  canvas.style.touchAction = 'none'
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.1, 100)
  const backdrop = horizon(),
    { root: craft, pulse } = ship(paint)
  const key = new T.DirectionalLight(0xffe1bb, 3.75)
  key.position.set(4, 15, 5)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -10, right: 10, bottom: -10, top: 10, near: 0.4, far: 32 })
  key.shadow.normalBias = 0.015
  key.shadow.bias = -0.00025
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const bounce = new T.DirectionalLight(0x509bff, 1.32)
  bounce.position.set(6, -10, -4)
  const rim = new T.DirectionalLight(0xaccdff, 2.75)
  rim.position.set(-6, 3, -10)
  const fill = new T.HemisphereLight(0xb0ceff, 0x84a3d2, 0.78)
  scene.add(backdrop.mesh, craft, key, bounce, rim, fill)
  let width: number,
    height: number,
    drag: { x: number; y: number; a: number; b: number } | null,
    last = 0,
    rx = 0,
    ry = 0,
    phase = 0
  function down(e: PointerEvent) {
    if (e.button !== 0) return
    drag = { x: e.clientX, y: e.clientY, a: rx, b: ry }
    canvas.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent) {
    if (!drag) return
    rx = drag.a + (e.clientX - drag.x) * 0.009
    ry = drag.b + (e.clientY - drag.y) * 0.009
  }
  function up() {
    drag = null
    if (reduced.matches) rx = ry = 0
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('lostpointercapture', up)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function draw(seconds: number, chapter = 0, level = 0) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const aspect = w / h,
      mobile = aspect < 1 && w <= 760
    if (width !== w || height !== h) {
      width = w
      height = h
      renderer.setPixelRatio(Math.min(1.5, devicePixelRatio, 2048 / Math.max(w, h)))
      renderer.setSize(w, h, false)
      const x = mobile ? 0.52 : 0.706,
        y = mobile ? 0.27 : 0.427
      camera.setViewOffset(w, h, w * (0.5 - x), h * (0.5 - y), w, h)
      camera.position.z = mobile ? 48 / Math.min(0.66, aspect * 1.1) : 49 / Math.min(1, aspect / 1.62)
    }
    const t = reduced.matches ? 0 : seconds
    const dt = Math.min(0.1, Math.max(0, seconds - last))
    last = seconds
    if (!drag && !reduced.matches) {
      rx *= Math.exp(-dt * 1.4)
      ry *= Math.exp(-dt * 1.4)
    }
    phase += (chapter - phase) * (reduced.matches ? 1 : 1 - Math.exp(-dt * 3))
    craft.rotation.set(
      -0.37 + Math.sin(t * 0.24) * 0.038 + ry + 0.35 * phase,
      0.73 + 0.095 * Math.sin(t * 0.19) + rx - 0.64 * phase,
      -1.09 + 0.022 * Math.cos(t * 0.21) - 0.051 * phase,
      'ZXY',
    )
    craft.position.y = 0.25 * Math.sin(t * 0.33)
    const puff = Math.max(0, 1 - Math.abs((t % 9) - 3.28) * 4)
    pulse(reduced.matches ? 0 : Math.min(1, Math.max(puff, Math.abs(chapter - phase) * 2)), t)
    backdrop.update(t, aspect, phase, level)
    renderer.render(scene, camera)
  }
  function dispose() {
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('lostpointercapture', up)
    discard(scene)
    backdrop.dispose()
    key.shadow.dispose()
    canvas.style.touchAction = ''
    renderer.dispose()
  }
  return { draw, dispose }
}

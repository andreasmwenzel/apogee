import * as T from 'three'
import { plumeLayer } from '../../src/render/plumes.ts'
import { pilot } from '../../src/cooperative/model.ts'
import { measure } from '../../src/flight/sim.ts'
import { rotate } from '../../src/flight/rotation.ts'
import { localScale } from '../../src/world/ground.ts'
import type { TrailState } from '../../src/render/trails.ts'

export function benchmark() {
  const renderer = new T.WebGLRenderer()
  renderer.setSize(1280, 720)
  const gl = renderer.getContext()
  const camera = new T.PerspectiveCamera(45, 1280 / 720, 0.1, 5000)
  const pixels = 360 * camera.projectionMatrix.elements[5]
  const rows = []
  for (const ships of [1, 8]) {
    const scene = new T.Scene()
    const update = plumeLayer(scene)
    const { f } = pilot(1)
    const fleet = Array.from({ length: ships }, () => ({ ...f, thrust: 1, throttle: 1, landed: false }))
    const state: TrailState = {
      view: 'pad',
      f: fleet[0],
      shared: { pad: 1 },
      companions: fleet.slice(1).map((ship, i) => ({
        mode: 'shared',
        signature: 'test',
        id: 'crew-' + (i + 2),
        b: f.b,
        at: () => ship,
      })),
    }
    // A side-on formation climbing at 220 m/s. Fill the history before timing.
    function frame(i: number) {
      const t = i / 60
      fleet.forEach((ship, j) =>
        Object.assign(ship, rotate(f.b, { x: j * 36, y: f.b.R + 1200 + 220 * t, z: 0 }, t), { t }),
      )
      update(state, measure(fleet[0]), 10, pixels, 1)
    }
    for (let i = 0; i < 600; i++) frame(i)
    const median = (run: () => void, count: number) => {
      const times = []
      for (let i = 0; i < 9; i++) {
        const start = performance.now()
        for (let j = 0; j < count; j++) run()
        times.push((performance.now() - start) / count)
      }
      return +times.sort((a, b) => a - b)[4].toFixed(4)
    }
    let tick = 600
    const cpu = median(() => frame(tick++), 60)
    for (const range of [85, 420]) {
      camera.position.set(((ships - 1) * 36 * localScale) / 2, 0, range)
      const draw = () => renderer.render(scene, camera)
      const batch = () => {
        for (let j = 0; j < 12; j++) draw()
        // Include clear, submission and one synchronizing readback per batch.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      }
      batch()
      rows.push({
        ships,
        range,
        points: renderer.info.render.points,
        prepareMs: cpu,
        drawMs: +(median(batch, 1) / 12).toFixed(4),
      })
    }
  }
  return rows
}

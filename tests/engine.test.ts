import test from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, Vector3, Mesh } from 'three'
import { rocket } from '../src/render/rocket.ts'
import { defaults, parts } from '../src/vehicle/parts.ts'

// Inspect the same batched meshes the camera sees, from just behind each jet.
function checkBells(craft: ReturnType<typeof rocket>, count: number) {
  assert.equal(craft.flames.length, count)
  craft.root.updateMatrixWorld(true)
  for (const jet of craft.flames) {
    const radius: unknown = jet.material.uniforms.radius.value
    assert.ok(typeof radius === 'number')
    const lookInside = (fraction: number) => {
      const origin = jet.position.clone().add(new Vector3(radius * fraction, -1, 0.005))
      const ray = new Raycaster(origin, new Vector3(0, 1, 0))
      return ray.intersectObject(craft.body, true)[0]
    }
    const throat = lookInside(0.05)
    const wall = lookInside(0.8)
    const lip = lookInside(0.985)
    assert.ok(throat.object instanceof Mesh && wall.object instanceof Mesh)
    assert.equal(throat.object.material, jet.userData.liner)
    assert.equal(wall.object.material, jet.userData.liner)
    assert.ok(throat.distance > wall.distance + radius * 0.32)
    assert.ok(wall.distance > lip.distance + radius * 0.14)
    assert.ok(Math.abs(lip.distance - 1) < 0.01)
  }
}

await test('each engine plume lines up with an open bell and a recessed throat', () => {
  for (const [engine, part] of parts.engine.entries()) {
    checkBells(rocket({ ...defaults, upper: null, tank: null, engine }), part.bells)
  }
})

await test('separation exposes the upper stage bell without a cap across the exit', () => {
  checkBells(rocket({ ...defaults, sideOnly: true }, 1), 1)
})

await test('Midge and Kestrel have distinct bell profiles at the same exit radius', () => {
  function wallDepth(id: string) {
    const engine = parts.engine.findIndex((part) => part.id === id)
    const craft = rocket({ ...defaults, upper: null, tank: null, engine })
    craft.root.updateMatrixWorld(true)
    const origin = craft.flames[0].position.clone().add(new Vector3(0.4, -1, 0))
    return new Raycaster(origin, new Vector3(0, 1, 0)).intersectObject(craft.body, true)[0].distance
  }
  assert.ok(Math.abs(wallDepth('engine-midge') - wallDepth('engine-kestrel')) > 0.01)
})

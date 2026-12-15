import test from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, Vector3 } from 'three'
import { rocket } from '../src/render/rocket.js'
import { defaults, parts } from '../src/vehicle/parts.js'

// Inspect the same batched meshes the camera sees, from just behind each jet.
function checkBells(craft, count) {
  assert.equal(craft.flames.length, count)
  craft.root.updateMatrixWorld(true)
  for (const jet of craft.flames) {
    const radius = jet.material.uniforms.radius.value
    const lookInside = (fraction) => {
      const origin = jet.position.clone().add(new Vector3(radius * fraction, -1, 0.005))
      const ray = new Raycaster(origin, new Vector3(0, 1, 0))
      return ray.intersectObject(craft.body, true)[0]
    }
    const throat = lookInside(0.05)
    const wall = lookInside(0.8)
    const lip = lookInside(0.985)
    assert.equal(throat.object.material, jet.userData.liner)
    assert.equal(wall.object.material, jet.userData.liner)
    assert.ok(throat.distance > wall.distance + 0.4)
    assert.ok(wall.distance > lip.distance + 0.1)
    assert.ok(Math.abs(lip.distance - 1) < 0.01)
  }
}

test('each engine plume lines up with an open bell and a recessed throat', () => {
  for (const [engine, part] of parts.engine.entries()) {
    checkBells(rocket({ ...defaults, upper: null, tank: null, engine }), part.bells)
  }
})

test('separation exposes the upper stage bell without a cap across the exit', () => {
  checkBells(rocket(defaults, 1), 1)
})

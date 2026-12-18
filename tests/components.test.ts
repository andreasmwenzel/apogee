import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Raycaster, Vector3, Scene, PerspectiveCamera } from 'three'
import { assemblyBay } from '../src/render/bay.ts'
import { component } from '../src/render/components.ts'
import { systemModels } from '../src/render/palette.ts'
import { rocket, RocketPiece } from '../src/render/rocket.ts'
import { parts } from '../src/vehicle/parts.ts'

await test('packed models keep Blender mounting faces and independent paint', () => {
  for (const name of ['Kestrel', 'Argent', 'Summit'] as const) {
    const blue = systemModels('blue').create(component, name)
    const green = systemModels('green').create(component, name)
    const bounds = new Box3()
    for (const [i, { geometry, material }] of blue.entries()) {
      geometry.computeBoundingBox()
      assert.ok(geometry.boundingBox)
      bounds.union(geometry.boundingBox)
      assert.notEqual(geometry, green[i].geometry)
      assert.notEqual(material, green[i].material)
      if (!material.name.startsWith('paint.')) assert.ok(material.color.equals(green[i].material.color))
    }
    for (const finish of ['primary', 'illuminated', 'dark'] as const) {
      const slot = blue.find((p) => p.material.name === 'paint.' + finish)
      assert.ok(slot)
      assert.equal('#' + slot.material.color.getHexString(), systemModels('blue').paint[finish])
    }
    const axis = name === 'Argent' ? 'z' : 'y'
    assert.ok(Math.abs(bounds.min[axis]) < 1e-5)
    assert.ok(Math.abs(bounds.max[axis] - { Kestrel: 1.32, Argent: 0.231, Summit: 0.384 }[name]) < 1e-5)
  }
})

await test('Pioneer seats the recovery pack and Summit can be picked at the host joint', () => {
  const pod = parts.pod.find((p) => p.id === 'pod-pioneer')
  assert.ok(pod)
  const craft = rocket({
    paint: 0,
    nodes: [
      { slot: 'pod', index: pod.index, sides: [], separator: 0 },
      { slot: 'engine', index: 0, sides: [] },
    ],
  })
  const row = craft.layout.rows[0]
  const podBounds = new Box3()
  craft.body.updateMatrixWorld()
  for (const m of craft.body.children)
    if (m instanceof RocketPiece && m.userData.slot === 'pod') podBounds.expandByObject(m, true)
  assert.ok(Math.abs(podBounds.max.y - (row.top - 0.85 - craft.height / 2)) < 1e-4)
  const ray = new Raycaster(new Vector3(0, row.base - 0.12 - craft.height / 2, 2), new Vector3(0, 0, -1))
  const hit = ray.intersectObject(craft.body)[0].object
  assert.ok(hit instanceof RocketPiece)
  assert.equal(hit.userData.slot, 'separator')
  assert.equal(hit.userData.node, 0)
  assert.equal(hit.userData.rank, 1)

  const camera = new PerspectiveCamera()
  camera.position.z = 10
  camera.updateMatrixWorld()
  const bay = assemblyBay(new Scene(), camera, () => craft)
  bay.update(undefined, 800, 600)
  const node = craft.layout.rows[1].n
  const before = hit.getWorldPosition(new Vector3())
  const drag = bay.grab({ node }, 0, { part: node, i: 1 })
  const { delta } = drag.move({ x: 600, y: 300 })
  assert.ok(delta.length() > 0.1)
  assert.ok(hit.getWorldPosition(new Vector3()).distanceTo(before.clone().add(delta)) < 1e-6)
  drag.release()
  assert.equal(hit.parent, craft.body)
  assert.ok(hit.getWorldPosition(new Vector3()).distanceTo(before) < 1e-6)
})

await test('Argent nozzles line up with the RCS mixer on rotated paired mounts', () => {
  for (const device of parts.utility.filter((p) => p.shape === 'rcs')) {
    const craft = rocket({
      paint: 0,
      sideOnly: true,
      nodes: [
        {
          slot: 'tank',
          index: 0,
          sides: [{ slot: 'utility', index: device.index, angle: Math.PI / 3, at: 0.5, copies: 2 }],
        },
      ],
    })
    craft.root.updateMatrixWorld(true)
    assert.equal(craft.jets.length, 6)
    for (const { origin, axis, direction, offset } of craft.jets) {
      for (const sign of axis === 2 ? [1] : [-1, 1]) {
        const outward = direction.clone().multiplyScalar(sign)
        const lip = origin.clone().addScaledVector(outward, offset)
        // A ray down the centre reaches the recessed throat behind the exit.
        const ray = new Raycaster(lip.clone().addScaledVector(outward, 0.1), outward.negate())
        const hit = ray.intersectObject(craft.body)[0]
        assert.ok(hit && hit.distance > 0.15 && hit.distance < 0.29)
      }
    }
  }
})

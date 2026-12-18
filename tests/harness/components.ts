import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { importedModel } from '../../src/render/imported.ts'
import { systemModels } from '../../src/render/palette.ts'
import { isMesh } from '../../src/render/resources.ts'

function slots(root: Object3D) {
  const result = new Map<string, MeshStandardMaterial>()
  root.traverse((object) => {
    if (!isMesh(object)) return
    for (const m of [object.material].flat()) {
      assert.ok(m instanceof MeshStandardMaterial)
      result.set(m.name, m)
    }
  })
  return result
}

function seat(root: Object3D, name: string, x: number, y: number, z: number) {
  const node = root.getObjectByName(name)
  assert.ok(node, name)
  assert.ok(node.getWorldPosition(new Vector3()).distanceTo(new Vector3(x, y, z)) < 1e-5, name)
}

for (const code of ['Kestrel', 'Argent', 'Summit']) {
  const data = readFileSync('.scratch/parts/components/' + code + '.glb')
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '')
  const bounds = new Box3().setFromObject(scene, true)
  if (code === 'Argent') {
    seat(scene, 'HullPad', 0, 0, 0)
    assert.ok(Math.abs(bounds.min.z) < 1e-5)
    seat(scene, 'ExhaustLeft', -0.23, 0, 0.118)
    seat(scene, 'ExhaustRight', 0.23, 0, 0.118)
    seat(scene, 'ExhaustUp', 0, 0.23, 0.118)
    seat(scene, 'ExhaustDown', 0, -0.23, 0.118)
  } else {
    const height = code === 'Kestrel' ? 1.32 : 0.384
    seat(scene, 'StackBase', 0, 0, 0)
    seat(scene, code === 'Kestrel' ? 'ParachuteSeat' : 'StackTop', 0, height, 0)
    assert.ok(Math.abs(bounds.min.y) < 1e-5 && Math.abs(bounds.max.y - height) < 1e-5, code)
  }
  const original = slots(scene)
  const blue = systemModels('blue')
  const instance = slots(blue.create(importedModel, scene))
  for (const finish of ['primary', 'dark', 'illuminated'] as const) {
    const m = instance.get('paint.' + finish)
    assert.ok(m)
    assert.notEqual(m, original.get(m.name))
    assert.equal('#' + m.color.getHexString(), blue.paint[finish])
    if (finish === 'illuminated') assert.equal('#' + m.emissive.getHexString(), blue.paint[finish])
  }
  for (const [name, m] of original) if (!name.startsWith('paint.')) assert.equal(instance.get(name), m)
  console.log(
    code,
    bounds
      .getSize(new Vector3())
      .toArray()
      .map((x) => x.toFixed(3)),
  )
}

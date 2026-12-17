import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, MeshStandardMaterial, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { importedModel } from '../../src/render/imported.ts'
import { systemModels, vehicleModels } from '../../src/render/palette.ts'
import { isMesh } from '../../src/render/resources.ts'

function materials(root: Object3D) {
  const slots = new Map<string, MeshStandardMaterial>()
  root.traverse((node) => {
    if (!isMesh(node)) return
    for (const material of [node.material].flat()) {
      if (material instanceof MeshStandardMaterial) slots.set(material.name, material)
    }
  })
  return slots
}

const data = readFileSync('dist/concepts/Surveyor.glb')
const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '')
const original = materials(scene)
const paints = [systemModels('red'), systemModels('green'), systemModels('blue'), vehicleModels({ paint: 5 })]
const fleet = paints.map((models) => models.create(importedModel, scene))

for (const [index, model] of fleet.entries()) {
  const slots = materials(model)
  const { paint } = paints[index]
  for (const finish of ['primary', 'dark', 'illuminated'] as const) {
    const material = slots.get('paint.' + finish)
    assert.ok(material, 'Missing paint.' + finish)
    assert.equal('#' + material.color.getHexString(), paint[finish])
    if (finish === 'illuminated') assert.equal('#' + material.emissive.getHexString(), paint.illuminated)
  }
  for (const [name, material] of original) {
    if (!name.startsWith('paint.')) assert.equal(slots.get(name), material)
  }

  const hinge = model.getObjectByName('Port0')
  assert.ok(hinge)
  const mixer = new AnimationMixer(model)
  mixer.clipAction(animations[0]).play()
  mixer.setTime(0)
  const stowed = hinge.quaternion.clone()
  mixer.setTime(3.75)
  assert.ok(stowed.angleTo(hinge.quaternion) > 1, 'Port panel did not deploy')
}

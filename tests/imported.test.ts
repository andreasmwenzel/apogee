import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { importedModel } from '../src/render/imported.ts'
import { systemModels } from '../src/render/palette.ts'

await test('a GLB instance takes its own paint without changing the shared model', () => {
  const band = new MeshStandardMaterial({ name: 'paint.primary', color: '#cccccc', roughness: 0.32 })
  const template = new Mesh(undefined, band)
  const first = systemModels('green').create(importedModel, template)
  const second = systemModels('blue').create(importedModel, template)
  assert.equal(first.material.color.getHexString(), '00ff00')
  assert.equal(second.material.color.getHexString(), '0000ff')
  assert.equal(template.material.color.getHexString(), 'cccccc')
  assert.equal(first.material.roughness, 0.32)
})

await test('painted and fixed materials coexist on one mesh and on nested parts', () => {
  const paint = { primary: '#00ff00', dark: '#116622', illuminated: '#99ffbb' }
  const rail = new MeshBasicMaterial({ name: 'paint.dark' })
  const lamp = new MeshStandardMaterial({ name: 'paint.illuminated', emissiveIntensity: 0.6 })
  const copper = new MeshStandardMaterial({ name: 'Copper', color: '#c57c4b' })
  const frame = new Mesh(undefined, [rail, lamp, copper])
  const hinge = new Mesh(undefined, rail)
  frame.add(hinge)
  const instance = importedModel(paint, frame)
  const child = instance.children[0]
  assert.ok(child instanceof Mesh)
  assert.equal(instance.material[0].color.getHexString(), '116622')
  assert.equal(instance.material[0], child.material)
  assert.equal(instance.material[2], copper)
  assert.equal(copper.color.getHexString(), 'c57c4b')
  const strip = instance.material[1]
  assert.ok(strip instanceof MeshStandardMaterial)
  assert.equal(strip.color.getHexString(), '99ffbb')
  assert.equal(strip.emissive.getHexString(), '99ffbb')
  assert.equal(strip.emissiveIntensity, 0.6)
})

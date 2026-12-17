import assert from 'node:assert/strict'
import test from 'node:test'
import { Color, type Object3D } from 'three'
import { meridianTower } from '../art/concepts/meridian-tower.ts'
import { craft } from '../src/descent/art.ts'
import { astronaut } from '../src/render/astronaut.ts'
import { canopyColor } from '../src/render/canopies.ts'
import { isMesh } from '../src/render/resources.ts'
import { systemModels, vehicleModels } from '../src/render/palette.ts'
import { emptyDesign } from '../src/vehicle/parts.ts'

function hasPaint(root: Object3D, paint: string) {
  const expected = new Color(paint).getHex()
  const color = new Color()
  let found = false
  root.traverse((node) => {
    if (found || !isMesh(node)) return
    const colors = node.geometry.attributes.color
    if (!colors) return
    for (let i = 0; i < colors.count; i++) {
      if (color.fromBufferAttribute(colors, i).getHex() === expected) {
        found = true
        return
      }
    }
  })
  return found
}

await test('system paint matches new vehicles, EVA suits and lander markings', () => {
  for (const [primary, trim] of [
    ['red', '#ff0000'],
    ['green', '#00ff00'],
    ['blue', '#0000ff'],
    [null, '#ff6224'],
  ] as const) {
    const models = systemModels(primary)
    assert.equal(trim, vehicleModels(emptyDesign(primary)).paint.primary)
    assert.ok(hasPaint(models.create(astronaut, 'terran').root, trim))
    assert.ok(hasPaint(models.create(craft), trim))
  }
})

await test('tower rails are darker than the markings and the mast beacon keeps its warning color', () => {
  for (const color of ['red', 'green', 'blue'] as const) {
    const models = systemModels(color)
    const tower = models.create(meridianTower)
    const { primary, dark, illuminated } = models.paint
    const lightness = (hex: string) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l
    assert.ok(lightness(dark) < lightness(primary))
    assert.ok(lightness(primary) < lightness(illuminated))
    assert.ok(hasPaint(tower, primary))
    assert.ok(hasPaint(tower, dark))
    assert.ok(hasPaint(tower, '#ed4029'))
  }
})

await test('a blue rocket keeps its own main canopy in a green system', () => {
  const models = systemModels('green')
  const config = emptyDesign('green')
  const original = vehicleModels(config).paint.primary
  config.paint = emptyDesign('blue').paint
  const repaint = vehicleModels(config).paint.primary
  assert.equal(canopyColor(0, original), '#00ff00')
  assert.equal(canopyColor(0, repaint), '#0000ff')
  for (const index of [1, 2]) assert.equal(canopyColor(index, original), canopyColor(index, repaint))
  assert.ok(hasPaint(models.create(craft), '#00ff00'))
})

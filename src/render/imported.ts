import { Color, type Material, type Object3D } from 'three'
import type { Paint } from './palette.ts'
import { isMesh } from './resources.ts'

// Three.js shares materials when cloning a scene. Copy each paint slot once
// per model, leaving unmarked hardware and the source GLB untouched.
export function importedModel<T extends Object3D>(paint: Paint, template: T): T {
  const root = template.clone()
  const colors = new Map([
    ['paint.primary', paint.primary],
    ['paint.dark', paint.dark],
    ['paint.illuminated', paint.illuminated],
  ])
  const copies = new Map<Material, Material>()
  function repaint(source: Material) {
    const color = colors.get(source.name)
    if (!color) return source
    const existing = copies.get(source)
    if (existing) return existing
    const copy = source.clone()
    if ('color' in copy && copy.color instanceof Color) copy.color.set(color)
    if (source.name === 'paint.illuminated' && 'emissive' in copy && copy.emissive instanceof Color)
      copy.emissive.set(color)
    copies.set(source, copy)
    return copy
  }
  root.traverse((node) => {
    if (!isMesh(node)) return
    const { material } = node
    node.material = Array.isArray(material) ? material.map(repaint) : repaint(material)
  })
  return root
}

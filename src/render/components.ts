import { unzlibSync, strFromU8 } from 'fflate'
import * as v from 'valibot'
import { isMesh } from './resources.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import stacks from './stacks.json' with { type: 'json' }
import originals from './components.json' with { type: 'json' }
import { importedModel } from './imported.ts'
import type { Paint } from './palette.ts'

const packed = { ...originals, ...stacks }
export type Component = keyof typeof packed
const numbers = v.array(v.number())
const assetSchema = v.object({
  shapes: v.array(v.tuple([v.array(numbers), v.union([numbers, v.number()])])),
  finishes: v.record(
    v.string(),
    v.object({
      color: numbers,
      metalness: v.number(),
      roughness: v.number(),
      emission: v.number(),
      copies: v.array(v.tuple([v.number(), numbers])),
    }),
  ),
})

// Blender stores each repeated fitting once. Bake the local transforms only on
// first use, combining all instances of each finish into a single draw call.
const templates = new Map<Component, T.Group>()
function unpack(name: Component) {
  const bytes = Uint8Array.from(atob(packed[name]), (c) => c.charCodeAt(0))
  const asset = v.parse(assetSchema, JSON.parse(strFromU8(unzlibSync(bytes))))
  const shapes = asset.shapes.map(([vertices, indices]) => {
    if (typeof indices === 'number') {
      // Revolve one edge at a time so the rims keep their sharp normals.
      const points = vertices.map(([z, r]) => new T.Vector2(r, z))
      const bands = points
        .slice(1)
        .map((point, i) =>
          new T.LatheGeometry([points[i], point], indices, -Math.PI / indices).deleteAttribute('uv'),
        )
      return mergeGeometries(bands).rotateX(Math.PI / 2)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        vertices.flatMap((v) => v.slice(0, 3)),
        3,
      ),
    )
    geometry.setAttribute(
      'normal',
      new T.Float32BufferAttribute(
        vertices.flatMap((v) => v.slice(3)),
        3,
      ),
    )
    geometry.setIndex(indices)
    return geometry
  })
  const root = new T.Group()
  for (const [finish, { copies, color, roughness, metalness, emission }] of Object.entries(asset.finishes)) {
    const geometry = mergeGeometries(
      copies.map(([shape, matrix]) => shapes[shape].clone().applyMatrix4(new T.Matrix4().fromArray(matrix))),
    )
    const material = new T.MeshStandardMaterial({
      name: finish,
      color: new T.Color().fromArray(color),
      roughness,
      metalness,
      emissiveIntensity: emission,
    })
    root.add(new T.Mesh(geometry, material))
  }
  templates.set(name, root)
  return root
}

export function component(paint: Paint, name: Component) {
  const root = importedModel(paint, templates.get(name) ?? unpack(name))
  return root.children.map((node) => {
    if (!isMesh(node) || !(node.material instanceof T.MeshStandardMaterial))
      throw Error('Invalid component ' + name)
    // A ship owns its buffers and materials through staging, breakup and disposal.
    return { geometry: node.geometry.clone(), material: node.material.clone() }
  })
}

// Static model counts. Measure draw calls, texture memory and frame time in the running game.
import type { BufferGeometry } from 'three'
import { crew } from '../../src/crew.ts'
import { astronaut } from '../../src/render/astronaut.ts'
import { component } from '../../src/render/components.ts'
import packed from '../../src/render/components.json' with { type: 'json' }
import { systemModels } from '../../src/render/palette.ts'
import { isMesh } from '../../src/render/resources.ts'

function measure(model: string, geometry: BufferGeometry[], packedBytes?: number) {
  let triangles = 0
  const buffers = new Set<ArrayBufferLike>()
  for (const mesh of geometry) {
    triangles += (mesh.index?.count ?? mesh.attributes.position.count) / 3
    if (mesh.index) buffers.add(mesh.index.array.buffer)
    for (const attr of Object.values(mesh.attributes)) buffers.add(attr.array.buffer)
  }
  const geometryBytes = Array.from(buffers).reduce((sum, b) => sum + b.byteLength, 0)
  return { model, packedBytes, geometryBytes, triangles }
}

const { paint } = systemModels('blue')
const models = Object.keys(packed).filter((key): key is keyof typeof packed => Object.hasOwn(packed, key))
console.table([
  ...models.map((name) =>
    measure(
      name,
      component(paint, name).map((m) => m.geometry),
      Buffer.from(packed[name], 'base64').byteLength,
    ),
  ),
  ...crew.map(({ id }) => {
    const geometry: BufferGeometry[] = []
    astronaut(paint, id).root.traverseVisible((node) => {
      if (isMesh(node)) geometry.push(node.geometry)
    })
    return measure(id, geometry)
  }),
])

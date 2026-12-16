import * as T from 'three'

// Keep Three's default geometry and material types when traversing an Object3D.
export function isMesh(node: T.Object3D): node is T.Mesh {
  return node instanceof T.Mesh
}

export function isDrawable(node: T.Object3D): node is T.Mesh | T.Line | T.Points | T.Sprite {
  return isMesh(node) || node instanceof T.Line || node instanceof T.Points || node instanceof T.Sprite
}

// Preserve a solid material's color when merging meshes into one draw call.
export function setVertexColor(geometry: T.BufferGeometry, color: T.ColorRepresentation) {
  const rgb = new T.Color(color)
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
}

export function discard(root: T.Object3D) {
  root.removeFromParent()
  const materials = new Set<T.Material>()
  root.traverse((node) => {
    if (node instanceof T.InstancedMesh) node.dispose()
    if (!isDrawable(node)) return
    node.geometry.dispose()
    if (Array.isArray(node.material)) for (const m of node.material) materials.add(m)
    else materials.add(node.material)
  })
  for (const material of materials) {
    if ('map' in material && material.map instanceof T.Texture) material.map.dispose()
    material.dispose()
  }
}

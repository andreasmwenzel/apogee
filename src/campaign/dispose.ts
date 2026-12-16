import { BufferGeometry, Material, Texture, type Scene } from 'three'

// Mission meshes use one material apiece, sometimes shared across meshes.
// Shader uniforms, lights and renderers are owned by the individual view.
export function disposeMissionScene(scene: Scene) {
  const resources = new Set<BufferGeometry | Material | Texture>()
  scene.traverse((node) => {
    if ('geometry' in node && node.geometry instanceof BufferGeometry) resources.add(node.geometry)
    if (!('material' in node) || !(node.material instanceof Material)) return
    const material = node.material
    if ('map' in material && material.map instanceof Texture) resources.add(material.map)
    resources.add(material)
  })
  for (const resource of resources) resource.dispose()
}

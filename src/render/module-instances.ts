import * as T from 'three'
import { discard, isMesh } from './resources.ts'
import { rocket } from './rocket.ts'
import type { StackNode } from '../vehicle/parts.ts'

// A block shares the same fixed meshes across many independent poses.
// Keep hot materials, motors and moving hardware on the regular vehicle path.
const capacity = 128
function block(nodes: StackNode[], paint: number, scene: T.Scene) {
  const { root } = rocket({ nodes, paint })
  root.updateMatrixWorld(true)
  const batch = new T.Group()
  const meshes: { mesh: T.InstancedMesh; local: T.Matrix4 }[] = []
  root.traverseVisible((node) => {
    if (!isMesh(node)) return
    const mesh = new T.InstancedMesh(node.geometry, node.material, capacity)
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.add(mesh)
    meshes.push({ mesh, local: node.matrixWorld.clone() })
  })
  scene.add(batch)
  return { batch, meshes }
}

export function moduleInstances(scene: T.Scene) {
  const keys = new WeakMap<StackNode[], string>()
  const groups = new Map<string, { blocks: ReturnType<typeof block>[]; count: number }>()
  const pose = new T.Object3D()
  const matrix = new T.Matrix4()
  function put(nodes: StackNode[], paint: number, pos: T.Vector3, yaw: number, pitch: number, bank: number) {
    let key = keys.get(nodes)
    if (!key) {
      key = JSON.stringify([paint, nodes])
      keys.set(nodes, key)
    }
    let group = groups.get(key)
    if (!group) {
      group = { blocks: [], count: 0 }
      groups.set(key, group)
    }
    const i = group.count++
    const page = Math.floor(i / capacity)
    const batch = (group.blocks[page] ??= block(nodes, paint, scene))
    pose.position.copy(pos)
    pose.rotation.set(0, yaw, -pitch, 'YZX')
    pose.rotateY(bank)
    pose.updateMatrix()
    for (const { mesh, local } of batch.meshes)
      mesh.setMatrixAt(i % capacity, matrix.multiplyMatrices(pose.matrix, local))
  }
  function flush() {
    for (const [key, g] of groups) {
      const n = Math.ceil(g.count / capacity)
      for (const b of g.blocks.splice(n)) discard(b.batch)
      if (!n) groups.delete(key)
      for (const [i, b] of g.blocks.entries())
        for (const { mesh } of b.meshes) {
          mesh.count = Math.min(capacity, g.count - i * capacity)
          mesh.instanceMatrix.needsUpdate = true
        }
      g.count = 0
    }
  }
  return { put, flush }
}

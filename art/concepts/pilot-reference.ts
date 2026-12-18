// Freeze the actual EVA rig on level ground for the Blender scale study.
import { Color, Vector3, ShaderMaterial } from 'three'
import { createSession } from '../../src/flight/session.ts'
import { astronaut } from '../../src/render/astronaut.ts'
import { createEvaMotion } from '../../src/render/eva-motion.ts'
import { systemModels } from '../../src/render/palette.ts'
import { isMesh } from '../../src/render/resources.ts'
import { design, starter } from '../../src/vehicle/parts.ts'
import { required } from '../../src/required.ts'

const session = createSession()
session.dispatch({ type: 'fieldTrip', value: { config: design(starter) } })
const pose = createEvaMotion().sample(required(session.state.f), 0)
const pilot = astronaut(systemModels(null).paint, 'terran')
pilot.walk({ ...pose, heading: 0 }, () => 0)
// Pose the existing hip, knee and elbow pivots without resizing the suit.
if (process.argv.includes('--seated')) {
  let legs = 0,
    arms = 0
  pilot.root.traverse((joint) => {
    if (joint.type !== 'Group') return
    const pivot = joint.children.find((child) => child.type === 'Group')
    if (!pivot) return
    if (pivot.position.y === -0.31) {
      joint.rotation.x = -1.54
      pivot.rotation.x = 1.44
      legs++
    } else if (pivot.position.y === -0.269) {
      joint.rotation.set(-0.32, 0, 0)
      pivot.rotation.x = -1.12
      arms++
    }
  })
  if (legs !== 2 || arms !== 2) throw Error('Recheck Terran joint positions')
}
pilot.root.updateMatrixWorld()
const vertices: number[][] = [],
  triangles: number[][] = [],
  colors: string[] = []
pilot.root.traverseVisible((node) => {
  if (!isMesh(node) || node.geometry.type === 'PlaneGeometry') return
  const { position, color } = node.geometry.attributes
  const offset = vertices.length
  const material = node.material
  const fallback = material instanceof ShaderMaterial ? 'c88129' : 'efede2'
  for (let i = 0; i < position.count; i++) {
    const v = new Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld)
    vertices.push([v.x, -v.z, v.y])
  }
  const indices = node.geometry.index?.array ?? Array.from({ length: position.count }, (_, i) => i)
  for (let i = 0; i < indices.length; i += 3) {
    triangles.push([offset + indices[i], offset + indices[i + 1], offset + indices[i + 2]])
    colors.push(color ? new Color().fromBufferAttribute(color, indices[i]).getHexString() : fallback)
  }
})
console.log(JSON.stringify({ vertices, triangles, colors }))

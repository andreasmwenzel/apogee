import { parts, type StackNode, type Design } from '../vehicle/parts.ts'
import type { Loose } from '../vehicle/loose.ts'
import type { PickResult } from '../vehicle/attachment.ts'
import { required } from '../required.ts'
import type { RenderState } from './scene.ts'
import * as T from 'three'
import { geometry, partOf } from '../vehicle/assembly.ts'
import { rocket, type ModelDesign } from './rocket.ts'

interface Figure {
  config: ModelDesign
  width: number
  height: number
  cx: number
  cy: number
}
export type LooseFigure = Figure & { item: Loose; x: number; y: number; scale: number }
export interface Bay {
  pickPort?: (x: number, y: number) => number
  ports?: { x: number; y: number }[]
  config: Design
  x: number
  y: number
  dx: number
  dy: number
  frameHeight: number
  unit: number
  space: ReturnType<typeof baySpace>
  figures: LooseFigure[]
  sides?: (PickResult & { x: number; y: number; width: number; height: number })[]
}

// Draw a single example of a detached radial group at a neutral angle. The
// original mount and copy count stay on the loose node for reattachment.
function figure({ node, tail }: Loose, paint: number): Figure {
  if (node.sides) {
    const nodes = [node, ...(tail ?? [])]
    const config = { nodes, paint, pod: node.slot === 'pod' ? node.index : null }
    const { height } = geometry(config)
    return { config, width: nodes.some((n) => n.sides.length) ? 5.2 : 2.12, height, cx: 0, cy: height / 2 }
  }
  if (node.slot === 'chute') {
    const pod: StackNode = { slot: 'pod', index: 0, sides: [node] }
    return {
      config: { nodes: [pod], paint, pod: 0, sideOnly: true },
      width: 1.1,
      height: 0.8,
      cx: 0,
      cy: 3.27,
    }
  }
  const part = partOf(node)
  const side = { ...node, at: 0.5, angle: Math.PI / 2, copies: 1 }
  const host: StackNode = { slot: 'tank', index: 0, sides: [side] }
  const config = { nodes: [host], paint, sideOnly: true }
  const tank = parts.tank[host.index]
  const mid = 1.23 + tank.length / 2
  if (part.slot === 'fins')
    return {
      config,
      width: part.width,
      height: part.height,
      cx: 1 + part.width / 2,
      cy: mid - 0.94 + part.height / 2,
    }
  if (part.slot === 'utility') {
    side.angle = Math.PI / 4
    const panel = ['grid', 'solar'].includes(part.shape)
    return { config, width: panel ? 3 : 1, height: 1, cx: panel ? 2 : 1, cy: mid }
  }
  const r = part.slot === 'tank' ? 0.74 : part.r
  const height = 3.26 + (part.slot === 'tank' ? part.length : tank.length + part.offset)
  return { config, width: 2 * r, height, cx: 1.12 + r, cy: height / 2 }
}

// Parking coordinates are relative to the usable bay, so resizing or switching
// from desktop to a touch layout keeps loose parts within reach.
export function baySpace(w: number, h: number, top: number) {
  const library = required(document.querySelector('.library')).getBoundingClientRect()
  const summary = required(document.querySelector('.summary')).getBoundingClientRect()
  const bottom = required(document.querySelector('.buildBottom')).getBoundingClientRect()
  const compact = w < 760
  const left = compact ? 0 : library.right
  const right = summary.left || w
  const y = required(document.querySelector('.buildTools')).getBoundingClientRect().bottom - top
  return {
    left,
    top: y,
    width: right - left,
    height: Math.max(1, Math.min(h, (compact ? library.top : bottom.top) - top) - y),
  }
}

function figureSize(item: Loose, bay: Bay, paint: number) {
  const { config, width, height, cx, cy } = figure(item, paint)
  const { space, unit } = bay
  const scale = item.node.sides
    ? unit
    : Math.min(
        Math.max(unit, 36 / Math.max(width, height)),
        (space.height * 0.8) / height,
        (space.width * 0.45) / width,
      )
  return { config, scale, cx, cy, width: Math.max(36, width * scale), height: height * scale }
}

export function looseFigures(s: RenderState): LooseFigure[] {
  const bay = required(s.bay)
  const { space } = bay
  const items = (s.loose ?? []).filter((item) => item !== s.dragSource?.loose)
  if (s.floating) items.push(s.floating)
  return items.map((item) => {
    const x = item === s.floating ? item.x : space.left + item.x * space.width
    const y = item === s.floating ? item.y : space.top + item.y * space.height
    const size = figureSize(item, bay, s.config.paint)
    return { item, x, y, ...size, height: Math.max(36, size.height) }
  })
}

export function looseLayer(renderer: T.WebGLRenderer, discard: (root: T.Object3D) => void) {
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(0, 1, 0, -1, 1, 3000)
  camera.position.z = 1500
  const key = new T.DirectionalLight(0xfff4de, 2.4)
  key.position.set(4, 6, 5)
  scene.add(new T.HemisphereLight(0xdcefff, 0x8394bd, 1.9), key)
  const models = new Map<string, ReturnType<typeof rocket>>()
  return (figures: LooseFigure[], w: number, h: number, azimuth: number) => {
    const used = new Set<string>()
    camera.right = w
    camera.bottom = -h
    camera.updateProjectionMatrix()
    renderer.autoClear = false
    for (const { config, scale, cx, cy, x, y } of figures) {
      const id = JSON.stringify(config)
      used.add(id)
      if (!models.has(id)) models.set(id, rocket(config, Infinity))
      const model = required(models.get(id))
      scene.add(model.root)
      model.body.position.set(-cx, -cy, 0)
      model.root.position.set(x, -y, 0)
      model.root.scale.setScalar(scale)
      model.root.rotation.set(0.105, config.sideOnly ? 0 : -azimuth, 0)
      renderer.clearDepth()
      renderer.render(scene, camera)
      scene.remove(model.root)
    }
    renderer.autoClear = true
    for (const [id, model] of models) {
      if (!used.has(id)) {
        discard(model.root)
        models.delete(id)
      }
    }
  }
}

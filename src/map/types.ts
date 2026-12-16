import type { PerspectiveCamera, Vector3, Vector3Like } from 'three'
import type { Body } from '../world/system.ts'
import type { MapState, MapObject, TrafficKind } from './sandbox.ts'

// Rendering and hit testing share the same camera, measured in units of frame.span.
export interface Point {
  x: number
  y: number
}
export interface Projection extends Point {
  depth: number
  scale: number
}
export interface Label extends Point {
  width: number
}
export interface Frame extends Point {
  z: number
  span: number
}
export interface Viewport extends Point {
  w: number
  h: number
  radius: number
}
export interface MapView {
  rect: Viewport
  frame: Frame
  points: Vector3Like[]
  objects: MapObject[]
  camera: PerspectiveCamera
  local: (x: number, y: number, z?: number) => Vector3
  project: (x: number, y: number, z?: number) => Projection
}
export interface BodyMarker extends Projection {
  id: number
  body: Body
  center: Vector3
  radius: number
  r: number
  hidden?: boolean
  tag?: Label
}
export interface ShipMarker extends Projection {
  id: string
  tag?: Label | null
}
export interface TrafficMarker extends ShipMarker {
  name: string
  kind: TrafficKind | 'owned'
  solar: boolean
  selected: boolean
}
export type Orbit =
  | { id: number; center: Vector3; radius: number; arc?: Vector3[]; selected: boolean; traffic?: never }
  | {
      id: string
      center?: never
      radius?: never
      arc: Vector3[]
      selected: boolean
      traffic: TrafficMarker['kind']
    }

export type MapContext = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'arc'
  | 'bezierCurveTo'
  | 'closePath'
  | 'clip'
  | 'drawImage'
  | 'fill'
  | 'fillRect'
  | 'fillStyle'
  | 'fillText'
  | 'font'
  | 'globalAlpha'
  | 'lineJoin'
  | 'lineTo'
  | 'lineWidth'
  | 'moveTo'
  | 'rect'
  | 'restore'
  | 'rotate'
  | 'save'
  | 'scale'
  | 'setLineDash'
  | 'shadowBlur'
  | 'shadowColor'
  | 'stroke'
  | 'strokeRect'
  | 'strokeStyle'
  | 'textAlign'
  | 'translate'
  | 'createLinearGradient'
  | 'createRadialGradient'
> & { measureText(text: string): Pick<TextMetrics, 'width'> }
export type MapRenderer = (
  canvas: MapContext,
  camera: PerspectiveCamera,
  nodes: BodyMarker[],
  orbits: Orbit[],
  trajectory: (Vector3 | null)[],
  preview: Vector3[],
  w: number,
  h: number,
  time: number,
  state: MapState,
  points: Vector3Like[],
) => void

import type { Paint } from './palette.ts'
import { required } from '../required.ts'
import * as T from 'three'
import mark from '../../public/mark.svg?raw'

// Enamel signs are part of the buildings, so they get the same perspective
// and illumination as the surrounding steel.
export function sign(paint: Paint, width: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 204
  const g = required(canvas.getContext('2d'))
  g.fillStyle = '#112237'
  g.fillRect(0, 0, 1024, 204)
  g.strokeStyle = '#778692'
  g.lineWidth = 6
  g.strokeRect(4, 4, 1016, 196)
  g.save()
  g.translate(21, 16)
  g.scale(3.8, 3.8)
  for (const p of new DOMParser().parseFromString(mark, 'image/svg+xml').querySelectorAll('path')) {
    g.fillStyle = p.hasAttribute('data-trim') ? paint.primary : required(p.getAttribute('fill'))
    g.fill(new Path2D(required(p.getAttribute('d'))))
  }
  g.restore()
  g.fillStyle = '#e1e8ee'
  g.font = 'bold 144px sans-serif'
  g.letterSpacing = '17px'
  g.fillText('APOGEE', 245, 155, 740)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.Mesh(new T.PlaneGeometry(width, width / 5), new T.MeshLambertMaterial({ map }))
}

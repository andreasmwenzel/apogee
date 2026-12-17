import type { Paint } from '../render/palette.ts'
import { required } from '../required.ts'
import { firmament } from './horizon.ts'
import { terra } from '../render/worlds.ts'

// Side elevation for browsers without WebGL. Cache the detailed paintwork
// separately from the sky so the craft still drifts in the foreground.
function profile(paint: Paint) {
  const image = document.createElement('canvas')
  image.width = 900
  image.height = 736
  const g = required(image.getContext('2d'))
  g.translate(450, 368)
  function tube(x: number, y: number, w: number, h: number, light = '#f7f2e7', dark = '#394d6b') {
    const coat = g.createLinearGradient(0, y - h / 2, 0, y + h / 2)
    coat.addColorStop(0, '#695f58')
    coat.addColorStop(0.14, light)
    coat.addColorStop(0.28, light)
    coat.addColorStop(0.87, dark)
    coat.addColorStop(1, '#9bbae1')
    g.fillStyle = coat
    g.fillRect(x, y - h / 2, w, h)
    g.strokeStyle = '#101929'
    g.strokeRect(x, y - h / 2, w, h)
  }
  function panels(sign: number) {
    g.save()
    g.scale(1, sign)
    tube(-53, 191, 12, 325)
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const x = i * 125 - 169,
          y = 117 + j * 123
        g.fillStyle = '#152c50'
        g.fillRect(x, y, 119, 119)
        for (let n = 0; n <= 12; n++) {
          g.strokeStyle = n % 6 ? '#5d77a6' : '#d7b58b'
          g.beginPath()
          g.moveTo(x + n * 10, y)
          g.lineTo(x + n * 10, y + 120)
          g.moveTo(x, y + n * 10)
          g.lineTo(x + 120, y + n * 10)
          g.stroke()
        }
      }
    g.restore()
  }
  panels(-1)
  panels(1)
  tube(-267, 0, 575, 143, '#e0af60', '#6b4425')
  for (const side of [-1, 1]) {
    const y = side * 61
    tube(-369, y, 95, 41, '#7b8898', '#172336')
    for (let x = 0; x < 6; x++) tube(-425 + x * 14, y, 15, 85 - x * 8, '#58616f', '#0f1722')
    tube(-260, y, 174, 44)
    for (const x of [-260, -108]) tube(x, y, 11, 44, paint.primary, paint.dark)
  }
  tube(-292, 0, 34, 189)
  tube(-273, 0, 8, 188, paint.primary, paint.dark)
  tube(-79, 0, 124, 157, '#63758c', '#182438')
  for (let x = -72; x < 15; x += 18) tube(x, 0, 8, 159)
  tube(34, 0, 19, 163, paint.primary, paint.dark)
  tube(75, 0, 222, 163)
  tube(91, 0, 21, 164, paint.primary, paint.dark)
  tube(300, 0, 35, 155)
  tube(335, 0, 28, 125, '#26446a', '#0a1c37')
  tube(363, 0, 22, 112)
  tube(385, 0, 7, 102, paint.primary, paint.dark)
  tube(392, 0, 27, 77, '#8496aa', '#172135')
  for (const x of [118, 148, 260, 290]) tube(x, 0, 3, 162, '#9ba3a8')
  g.font = 'bold 22px sans-serif'
  g.fillStyle = '#0c2340'
  g.fillText('APOGEE', 158, -14)
  return image
}

export function fallback(paint: Paint, canvas: HTMLCanvasElement) {
  const g = required(canvas.getContext('2d'))
  const stars = firmament(),
    craft = profile(paint)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let cache: HTMLCanvasElement | undefined,
    chapter: number,
    route: number,
    ready = false
  function draw(seconds: number, index = 0, level = 0) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const mobile = w < h && w <= 760
    if (
      !cache ||
      w !== canvas.width ||
      h !== canvas.height ||
      index !== chapter ||
      route !== level ||
      (!ready && terra?.naturalWidth)
    ) {
      chapter = index
      route = level
      canvas.width = w
      canvas.height = h
      g.drawImage(stars.image, 0, 0, w, h)
      const r = h * (mobile ? 1.05 : 1.86),
        x = w * 1.19,
        y = h * 0.28 + r
      const sky = g.createRadialGradient(x, y, 0, x, y, r * 1.09)
      sky.addColorStop(0, '#051022')
      sky.addColorStop(0.76, '#08182e')
      sky.addColorStop(0.9, index === 2 ? ['#b5a598', '#ec4520', '#63cedf'][level] : '#1365bd')
      sky.addColorStop(1 / 1.09, '#b3e1ff')
      sky.addColorStop(0.943, index === 2 ? '#48362e22' : '#296dce66')
      sky.addColorStop(1, '#1757ae00')
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      if (terra?.complete && terra?.naturalWidth) {
        g.save()
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.clip()
        g.globalCompositeOperation = 'screen'
        g.globalAlpha = 0.45
        if (index === 2) g.filter = 'grayscale(1)'
        g.drawImage(terra, -w * 0.2, h * 0.21, w * 1.2, h * 0.85)
        g.restore()
      }
      const sx = x - r * 0.25,
        sy = y - r * Math.sqrt(1 - 0.25 ** 2)
      const glow = g.createRadialGradient(sx, sy, 0, sx, sy, h * 0.33)
      glow.addColorStop(0, 'white')
      glow.addColorStop(0.06, '#fff9cc')
      glow.addColorStop(0.22, index === 1 ? '#609bffad' : '#ff863ca1')
      glow.addColorStop(1, '#ff965500')
      g.fillStyle = glow
      g.fillRect(0, 0, w, h)
      cache = document.createElement('canvas')
      cache.width = w
      cache.height = h
      required(cache.getContext('2d')).drawImage(canvas, 0, 0)
      ready = !!terra?.complete && !!terra.naturalWidth
    }
    const t = reduced.matches ? 0 : seconds
    g.drawImage(cache, 0, 0)
    g.save()
    g.translate(w * (mobile ? 0.514 : 0.705), h * (mobile ? 0.27 : 0.42) + Math.sin(t * 0.4) * 4)
    g.rotate(-0.48 + 0.024 * Math.sin(t * 0.2) + 0.06 * index)
    const scale = mobile ? Math.min(w * 0.85, h * 0.4) : Math.min(w * 0.46, h * 0.71)
    g.drawImage(craft, -scale * 0.5, -scale * 0.41, scale, scale * 0.82)
    g.restore()
  }
  return { draw, dispose: () => stars.dispose() }
}

// Render the same room tick from the center pad, then in three tracking cameras.
import { canvas, draw, initScene, resize, startupImages } from '../../../src/render/scene.ts'
import { systemModels } from '../../../src/render/palette.ts'
import { measure, type Flight } from '../../../src/flight/sim.ts'
import { required } from '../../../src/required.ts'
import { pads } from '../../../src/cooperative/pads.ts'

const width = 1632,
  height = 918,
  panel = width / 3
const film = document.createElement('canvas')
film.width = width
film.height = height
const ctx = required(film.getContext('2d'))
const names = ['Violet', 'Titan', 'Cobalt']
const colors = ['#c4a2ff', '#ff9b4d', '#75ceff']
const finish = new Map<number, number>()
export async function prepare() {
  initScene(systemModels(undefined))
  await Promise.all(startupImages(2).map((image) => image.decode()))
  const font = new FontFace('Inter', 'url(/font.woff2)', { weight: '100 900' })
  document.fonts.add(await font.load())
}
function label(text: string, x: number, y: number, size: number, color = '#fff', weight = 600) {
  ctx.font = weight + ' ' + size + 'px Inter'
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
function band(from: number, to: number) {
  const gradient = ctx.createLinearGradient(0, from, 0, to)
  gradient.addColorStop(0, '#030d1bf5')
  gradient.addColorStop(1, '#030d1b00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, from, width, to - from)
}
export function frame({ ships, t }: { ships: Flight[]; t: number }) {
  const split = t >= 6
  const w = split ? 960 : width
  if (canvas.width !== w || canvas.height !== height) {
    canvas.style.width = w + 'px'
    canvas.style.height = height + 'px'
    resize()
  }
  const center = ships[1]
  // Playwright serializes bodies by value. Restore the common Terra reference.
  for (const f of ships) f.b = center.b
  for (const i of split ? [0, 1, 2] : [1]) {
    const f = ships[i]
    const companions = split
      ? []
      : [0, 2].map((n) => ({
          id: String(n),
          mode: 'shared' as const,
          signature: String(n),
          at: () => ships[n],
          b: f.b,
        }))
    const zoom = split ? 1.1 + 0.34 * Math.min(1, (t - 6) / 30) : 0.46 + 0.2 * Math.min(1, Math.max(0, t) / 5)
    draw(
      {
        view: 'pad',
        selected: 2,
        site: 2,
        config: f.config,
        f,
        bodies: f.bodies,
        shared: { pad: i + 1 },
        companions,
        camera: { zoom, azimuth: 0, tilt: 0 },
      },
      t,
    )
    if (split) ctx.drawImage(canvas, (w - panel) / 2, 0, panel, height, i * panel, 0, panel, height)
    else ctx.drawImage(canvas, 0, 0)
  }
  if (split)
    for (const x of [panel, 2 * panel]) {
      ctx.fillStyle = '#071220'
      ctx.fillRect(x - 2, 0, 4, height)
    }
  band(0, 160)
  band(height, height - 230)
  ctx.textAlign = 'left'
  label('APOGEE', 38, 53, 27, '#fff', 820)
  label('MERIDIAN   /   TERRA', 177, 52, 19, '#c2d9ec')
  ctx.textAlign = 'right'
  label(split ? '4×  REPLAY' : '1×  REPLAY', width - 38, 52, 20, '#e2f0ff')
  ctx.textAlign = 'center'
  const s = Math.floor(Math.abs(t))
  const time = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
  label('T' + (t < 0 ? '−' : '+') + time, width / 2, 55, 32)
  if (!split) {
    label(t < 0 ? 'Three rockets. One ignition.' : 'Simultaneous ascent', width / 2, 126, 38, '#fff', 720)
    label(pads[1].metres + ' m between pads', width / 2, 162, 22, '#e3eeff')
  } else {
    label('SPACE BEGINS AT ' + center.b.H / 1000 + ' KM', width / 2, 92, 16, '#a9c5e2')
  }
  for (const [i, f] of ships.entries()) {
    const x = (i + 0.5) * panel
    const m = measure(f)
    if (m.alt >= f.b.H && !finish.has(i)) finish.set(i, t)
    const crossed = finish.get(i)
    label('0' + (i + 1) + '   /   ' + names[i].toUpperCase(), x, height - 119, 22, colors[i], 750)
    if (split) {
      label((m.alt / 1000).toFixed(1) + ' km', x, height - 64, 47)
      label(
        crossed !== undefined
          ? 'IN SPACE  ·  T+' + crossed.toFixed(1) + ' s'
          : Math.round(m.vr) + ' m/s up   ·   ' + f.stages.length + ' stages',
        x,
        height - 26,
        20,
        crossed !== undefined ? '#77ffcb' : '#daeaff',
      )
      ctx.fillStyle = '#516581'
      ctx.fillRect(i * panel + 22, height - 6, panel - 44, 4)
      ctx.fillStyle = crossed !== undefined ? '#77ffcb' : colors[i]
      ctx.fillRect(i * panel + 22, height - 6, (panel - 44) * Math.min(1, m.alt / f.b.H), 4)
    } else {
      label(['Single core', 'Heavy boosters', 'Light boosters'][i], x, height - 72, 31)
    }
  }
  return film.toDataURL('image/jpeg', 0.95).split(',')[1]
}

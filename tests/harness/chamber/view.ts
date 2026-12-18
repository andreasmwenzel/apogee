import {
  chamber,
  step,
  trials,
  fixtures,
  surfaces,
  probes,
  point,
  totals,
  settled,
  dt,
  stroke,
  rad,
  type Trial,
} from './model.ts'

function element<T extends Element>(selector: string) {
  const el = document.querySelector<T>(selector)
  if (!el) throw new Error(selector)
  return el
}
const canvas = element<HTMLCanvasElement>('canvas'),
  g = canvas.getContext('2d')
if (!g) throw new Error('Canvas unavailable')
const play = element<HTMLButtonElement>('#play'),
  slider = element<HTMLInputElement>('#time'),
  rate = element<HTMLSelectElement>('#rate')
const panel = element('#conditions'),
  events = element('#events')
let config = { ...trials['Pad landing'] },
  w = chamber(config),
  running = false,
  carry = 0
function controls() {
  panel.replaceChildren()
  function field(key: keyof Trial, title: string, values: string[] | [number, number] | null) {
    const label = document.createElement('label')
    label.textContent = title
    const input =
      values && typeof values[0] === 'string'
        ? document.createElement('select')
        : document.createElement('input')
    if (input instanceof HTMLSelectElement) {
      for (const value of values ?? []) input.add(new Option(String(value)))
    } else if (values) {
      input.type = 'number'
      input.min = String(values[0])
      input.max = String(values[1])
      input.step = 'any'
    } else {
      input.type = 'checkbox'
      input.checked = config.breakable
    }
    input.value = String(config[key])
    input.onchange = () => {
      if (!input.checkValidity() || !input.value) {
        input.value = String(config[key])
        return
      }
      const value =
        input instanceof HTMLSelectElement
          ? input.value
          : input.type === 'checkbox'
            ? input.checked
            : Number(input.value)
      config = { ...config, [key]: value }
      preset('')
      seek(0)
      if (key === 'b' || key === 'a') controls()
    }
    label.append(input)
    panel.append(label)
  }
  field('a', 'Projectile A', Object.keys(fixtures))
  field('b', 'Target B', ['Surface', ...Object.keys(fixtures)])
  if (config.b === 'Surface') {
    field('surface', 'Surface', Object.keys(surfaces))
    field('slope', 'Slope · °', [-35, 35])
    if (config.a === 'Lander') field('stance', 'Half stance · m', [1.2, 4])
  } else field('offset', 'A height offset · m', [-8, 8])
  field('gravity', 'Gravity · m/s²', [0, 25])
  field('drift', 'A horizontal · m/s', [-40, 40])
  field('descent', 'A downward · m/s', [-20, 40])
  field('angle', 'A tilt · °', [-180, 180])
  field('fuel', 'Tank fill · %', [0, 100])
  field('breakable', 'Allow separation', null)
}
function preset(name: string) {
  for (const button of document.querySelectorAll('nav button'))
    button.setAttribute('aria-pressed', String(button.textContent === name))
}
for (const [name, t] of Object.entries(trials)) {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => {
    config = { ...t }
    preset(name)
    controls()
    seek(0)
  }
  element('nav').append(button)
}
function draw(ctx: CanvasRenderingContext2D) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight,
    dpr = devicePixelRatio
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#0b1522'
  ctx.fillRect(0, 0, width, height)
  const points = w.bodies.flatMap((b) => probes(b, config))
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  const left = Math.min(...xs),
    right = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys)
  const scale = Math.min(width / Math.max(18, right - left + 6), height / Math.max(12, top - bottom + 6))
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2
  const X = (x: number) => width / 2 + (x - cx) * scale,
    Y = (y: number) => height / 2 - (y - cy) * scale
  function line(x: number, y: number, u: number, v: number, color: string, size = 1) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.stroke()
  }
  const grid = 2 ** Math.ceil(Math.log2(30 / scale))
  for (let x = Math.floor((cx - width / 2 / scale) / grid) * grid; X(x) < width; x += grid)
    line(X(x), 0, X(x), height, '#192a3c')
  for (let y = Math.floor((cy - height / 2 / scale) / grid) * grid; Y(y) > 0; y += grid)
    line(0, Y(y), width, Y(y), '#192a3c')
  if (w.plane) {
    const l = Y(((cx - width / 2 / scale) * -w.nx) / w.ny),
      r = Y(((cx + width / 2 / scale) * -w.nx) / w.ny)
    ctx.beginPath()
    ctx.moveTo(0, l)
    ctx.lineTo(width, r)
    ctx.lineTo(width, height)
    ctx.lineTo(0, height)
    ctx.fillStyle = config.surface === 'Ice' ? '#20465d' : '#2b3542'
    ctx.fill()
    line(0, l, width, r, '#91b2cf', 2)
    ctx.fillStyle = '#b4c5d9'
    ctx.textAlign = 'center'
    ctx.font = '11px monospace'
    for (let x = Math.floor((cx - width / 2 / scale) / (grid * 2)) * grid * 2; X(x) < width; x += grid * 2) {
      const ground = Y((-x * w.nx) / w.ny)
      line(X(x), ground, X(x), ground + 6, '#91b2cf')
      ctx.fillText(x + ' m', X(x), ground + 19)
    }
  }
  ctx.font = '12px monospace'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#b4c5d9'
  ctx.fillText('GRID ' + grid + ' m   /   ' + config.gravity + ' m/s²', 16, 24)
  ctx.textAlign = 'center'
  for (const b of w.bodies) {
    const color = b.label === 'A' ? '#ff9859' : '#70d3ff'
    for (const p of probes(b, config)) {
      let x = X(p.x),
        y = Y(p.y)
      if (p.foot) {
        const distance = Math.max(0, Math.min(stroke, p.r - p.x * w.nx - p.y * w.ny))
        x += distance * w.nx * scale
        y -= distance * w.ny * scale
        const root = point(b, 0, p.piece.h)
        line(X(root.x), Y(root.y), x, y, '#9fb9ca', 4)
        line(x - 0.25 * scale, y, x + 0.25 * scale, y, color, 5)
        continue
      }
      ctx.fillStyle = b.label === 'A' ? '#4d3027' : '#153749'
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(x, y, scale, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      line(
        x + 0.68 * scale * Math.cos(b.angle),
        y - 0.68 * scale * Math.sin(b.angle),
        x + scale * Math.cos(b.angle),
        y - scale * Math.sin(b.angle),
        color,
        3,
      )
      ctx.fillStyle = '#fff'
      if (scale > 20) ctx.fillText(p.piece.part.name, x, y - 6)
    }
    const x = X(b.x),
      y = Y(b.y)
    line(x - 6, y, x + 6, y, 'white', 2)
    line(x, y - 6, x, y + 6, 'white', 2)
  }
  for (const h of w.hits) {
    const age = w.tick * dt - h.time
    if (age > 0.45) continue
    ctx.strokeStyle = h.cut ? '#ff5368' : '#ffba5b'
    ctx.beginPath()
    ctx.arc(X(h.x), Y(h.y), 6 + age * 35, 0, Math.PI * 2)
    ctx.stroke()
  }
}
function render() {
  if (g) draw(g)
  slider.value = String(w.tick)
  element('output').textContent = (w.tick * dt).toFixed(3) + ' s'
  play.textContent = running ? 'Pause' : w.tick === 2880 ? 'Replay' : 'Run'
  element('#metrics').textContent =
    'Kinetic ' +
    (totals(w.bodies).K / 1000).toFixed(1) +
    ' kJ   /   Peak stroke ' +
    ((100 * w.compression) / stroke).toFixed(0) +
    '%   /   Bodies ' +
    w.bodies.length +
    '\n' +
    w.bodies
      .map(
        (b) =>
          b.label +
          '  ' +
          (b.mass / 1000).toFixed(2) +
          ' t   ' +
          b.pieces.map((p) => p.part.name).join('/') +
          '   x ' +
          b.x.toFixed(2) +
          ' m   v (' +
          b.vx.toFixed(2) +
          ', ' +
          b.vy.toFixed(2) +
          ') m/s   ' +
          (b.spin / rad).toFixed(1) +
          ' °/s' +
          (settled(b) ? '   Rest' : ''),
      )
      .join('\n')
  if (events.childElementCount !== w.hits.length) {
    events.replaceChildren()
    for (const h of w.hits) {
      const button = document.createElement('button')
      button.textContent =
        h.time.toFixed(3) +
        ' s   ' +
        h.name +
        '   ' +
        h.speed.toFixed(2) +
        ' m/s   ' +
        (h.energy / 1000).toFixed(1) +
        ' kJ' +
        (h.cut ? '   • SEPARATION' : '')
      button.onclick = () => seek(Math.round(h.time / dt))
      events.prepend(button)
    }
  }
  if (!w.hits.length) events.textContent = 'Waiting for first contact'
}
function seek(tick: number) {
  running = false
  carry = 0
  if (tick <= w.tick) w = chamber(config)
  while (w.tick < Math.min(tick, 2880)) step(w)
  render()
}
play.onclick = () => {
  if (w.tick === 2880) seek(0)
  running = !running
  render()
}
element<HTMLButtonElement>('#reset').onclick = () => seek(0)
element<HTMLButtonElement>('#step').onclick = () => seek(w.tick + 1)
slider.oninput = () => seek(Number(slider.value))
let last = performance.now()
function frame(now: number) {
  if (running) {
    carry += (Math.min(100, now - last) * Number(rate.value)) / 1000
    while (carry >= dt && w.tick < 2880) {
      step(w)
      carry -= dt
    }
    if (w.tick === 2880) running = false
    render()
  }
  last = now
  requestAnimationFrame(frame)
}
preset('Pad landing')
controls()
render()
window.addEventListener('resize', render)
requestAnimationFrame(frame)

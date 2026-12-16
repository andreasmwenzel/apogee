import type { Mission } from '../campaign/types.ts'
import type { Descent } from './flight.ts'
import { required } from '../required.ts'
import { missionListener } from '../campaign/listen.ts'
import { advance, approach, ignition, projectedX, impactTime } from './flight.ts'
import { makeView } from './scene.ts'

function audio() {
  const context = new AudioContext()
  const gain = context.createGain(),
    filter = context.createBiquadFilter(),
    src = context.createBufferSource()
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  src.buffer = buffer
  src.loop = true
  src.connect(filter).connect(gain).connect(context.destination)
  gain.gain.value = 0
  src.start()
  function tone(hz: number, delay = 0, duration = 0.22) {
    const start = context.currentTime + delay
    const osc = context.createOscillator(),
      vol = context.createGain()
    osc.frequency.value = hz
    vol.gain.setValueAtTime(0.054, start)
    vol.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(vol).connect(context.destination)
    osc.start(start)
    osc.stop(start + duration)
  }
  function mix(f: Descent, elapsed: number) {
    const hit = f.phase === 'lost'
    const v = hit ? Math.exp(-elapsed * 3) : f.burn * 0.72 + Math.abs(f.jet) * 0.062
    gain.gain.setTargetAtTime(f.phase === 'paused' ? 0 : v, context.currentTime, 0.056)
    filter.frequency.setTargetAtTime(
      hit ? 85 + v * 1400 : Math.abs(f.jet) > 0 ? 820 : 135 + f.burn * 235,
      context.currentTime,
      0.05,
    )
  }
  return { tone, mix, close: () => context.close() }
}

function overlay(
  canvas: HTMLCanvasElement,
  f: Descent,
  project?: (x: number, y: number, z?: number) => [number, number],
) {
  const g = required(canvas.getContext('2d'))
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const d = Math.min(devicePixelRatio, 2)
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d)
    canvas.height = Math.round(h * d)
    g.setTransform(d, 0, 0, d, 0, 0)
  }
  g.clearRect(0, 0, w, h)
  if (!project) {
    const ratio = Math.min((h * 0.48) / (f.y + 14), (w * 0.62) / (Math.abs(f.x) + 24))
    project = (x, y) => [w / 2 + (x - f.x * 0.5) * ratio, h * 0.74 - y * ratio]
    const [tx, ty] = project(0, 0)
    g.fillStyle = '#16263b'
    g.fillRect(0, ty, w, h - ty)
    g.fillStyle = '#70fcd3'
    g.fillRect(tx - f.radius * ratio, ty, 2 * f.radius * ratio, 5)
    if (f.phase !== 'lost') {
      g.save()
      g.translate(...project(f.x, f.y))
      g.scale(ratio, ratio)
      g.rotate(-f.lean)
      g.fillStyle = '#ffac53'
      g.fillRect(-2, -3, 4, 2)
      g.fillStyle = '#fff'
      g.fillRect(-1.3, -5, 2.6, 2)
      g.fillRect(-2.5, -1, 0.6, 1)
      g.fillRect(1.9, -1, 0.6, 1)
      g.fillStyle = '#a2efff'
      g.fillRect(-0.6, -1, 1.2, 9 * f.burn)
      g.restore()
    }
  }
  if (f.result) return
  const flight = impactTime(f)
  const x = projectedX(f, flight)
  const color = Math.abs(x) <= f.radius ? '#81ffce' : '#ffba62'
  g.save()
  g.lineWidth = 2
  g.shadowColor = '#071221'
  g.shadowBlur = 3
  const [px, py] = project(x, 0.3)
  if (f.y > 2) {
    g.strokeStyle = color
    g.beginPath()
    g.setLineDash([2, 6])
    for (let i = 0; i <= 48; i++) {
      const t = (flight * i) / 48
      g.lineTo(...project(projectedX(f, t), f.y + f.vy * t - f.g * t * t * 0.5))
    }
    g.stroke()
    g.setLineDash([])
    g.beginPath()
    g.ellipse(px, py, 10, 5, 0, 0, Math.PI * 2)
    g.stroke()
  }
  if (f.vent && f.time - f.vent < 1.2) {
    const t = f.time - f.vent
    const [x, y] = project(-8, 1)
    const [u, v] = project(9, 19)
    g.strokeStyle = 'rgba(175,238,255,' + Math.max(0, 0.8 - t * 0.7) + ')'
    g.lineWidth = 1
    for (let i = 0; i < 52; i++) {
      const k = (t * 1.1 + i * 0.317) % 1
      const px = x + (u - x) * k * (1 + 0.5 * Math.cos(i))
      const py = y + (v - y) * k * (1 + 0.4 * Math.sin(i))
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(px + (u - x) * 0.04, py + (v - y) * 0.04)
      g.stroke()
    }
  }
  if (w >= 780 && h >= 520 && f.y > 5 && f.phase === 'flying') {
    const [sx, sy] = project(f.x, f.y + 2.5)
    const margin = Math.max(72, Math.abs(project(f.x + 4, f.y)[0] - sx) + 18)
    g.textAlign = 'left'
    g.font = '13px "Space Mono", monospace'
    g.fillStyle = '#f8fcff'
    g.fillText(f.y.toFixed(1) + ' m', sx + margin, sy)
    g.fillStyle = -f.vy > f.sink ? '#ffc078' : '#9dffdf'
    g.fillText('↓ ' + (-f.vy).toFixed(1) + ' m/s', sx + margin, sy + 18)
    g.strokeStyle = '#d8e6ff99'
    g.beginPath()
    g.moveTo(sx + margin - 22, sy - 4)
    g.lineTo(sx + margin - 8, sy - 4)
    g.stroke()
  }
  const [tx, ty] = project(0, 0)
  const left = project(-f.radius, 0)[0],
    right = project(f.radius, 0)[0]
  g.strokeStyle = '#8affd7'
  for (const [a, s] of [
    [left, 1],
    [right, -1],
  ]) {
    g.beginPath()
    g.moveTo(a, ty - 12)
    g.lineTo(a, ty + 6)
    g.lineTo(a + s * 9, ty + 6)
    g.stroke()
  }
  g.fillStyle = '#9dffdf'
  g.textAlign = 'center'
  g.font = 'bold 12px "Space Mono", monospace'
  if (ty < h * 0.775) g.fillText('LZ 0' + (f.level + 1), tx, ty + 23)
  g.restore()
}

export function mount(root: HTMLElement, { level, finish, exit, sound, reserve, job, best }: Mission) {
  const f = approach(level, reserve, job)
  const host = document.createElement('div')
  host.className = 'descent'
  root.appendChild(host)
  const layout = (key: string, label: string, unit: string) =>
    '<div><span>' + label + '</span><b data-val="' + key + '"></b><small>' + unit + '</small></div>'
  host.innerHTML = `
    <canvas aria-label="Lunar landing approach"></canvas><canvas class="d-prediction"></canvas>
    <div class="d-glass"></div>
    <div class="d-chapter"><span>Powered descent · 0${level + 1}</span><strong>${f.name} / ${f.zone}</strong></div>
    <div class="d-actions">
      <button data-command="pause" aria-label="Pause flight">Ⅱ</button>
      <button data-command="exit" aria-label="Exit descent">×</button>
    </div>
    <div class="d-cue"><span></span><strong></strong><div></div></div>
    <div class="d-bottom">
      <div class="d-readings">
        ${layout('x', 'To pad', 'm')}${layout('vx', 'Drift', 'm/s')}${layout('y', 'Altitude', 'm')}${layout('vy', 'Descent', 'm/s')}${layout('fuel', 'Fuel', '%')}
      </div>
      <div class="d-steer"><button data-key="left" aria-label="Steer left">← <kbd>A</kbd></button><button data-key="right" aria-label="Steer right">→ <kbd>D</kbd></button></div>
      <button data-key="brake">Brake <kbd>SPACE</kbd><i></i></button>
    </div>
    <div class="d-hold" hidden><strong>Flight paused</strong><p></p><button data-command="resume">Resume</button><button data-command="exit">Leave flight</button></div>
  `
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
    required(host.querySelector<T>(selector), selector)
  if (job?.target) $('.d-chapter span').textContent = job.target
  const view = makeView($<HTMLCanvasElement>('canvas'), f)
  const stopped = $('.d-hold'),
    pause = $<HTMLButtonElement>('[data-command=pause]')
  const cue = $('.d-cue'),
    caption = $('.d-cue span'),
    headline = $('.d-cue strong'),
    hint = $('.d-cue div')
  const values = Object.fromEntries(
    [...host.querySelectorAll<HTMLElement>('[data-val]')].map((el) => [required(el.dataset.val), el]),
  )
  const buttons = [...host.querySelectorAll<HTMLElement>('[data-key]')]
  const controller = new AbortController()
  const held = new Map<string | number, string>()
  const keys: Partial<Record<string, string>> = {
    ArrowLeft: 'left',
    KeyA: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    Space: 'brake',
    KeyW: 'brake',
    ArrowUp: 'brake',
  }
  let frame: number,
    ac: ReturnType<typeof audio> | undefined,
    last: number | undefined,
    previous: Descent['phase'] = 'ready',
    clock = 0,
    elapsed = 0,
    credit = 0,
    warning = false
  const down = (k: string) => [...held.values()].includes(k)
  function hold(key: string, id: string | number) {
    if (f.result || f.phase === 'paused') return
    if (f.phase === 'ready') {
      f.phase = 'flying'
      if (sound && window.AudioContext) ac = audio()
      ac?.tone(392)
      last = performance.now()
    }
    held.set(id, key)
  }
  function toggle() {
    if (f.result) return
    held.clear()
    if (f.phase === 'paused') {
      f.phase = previous
      last = performance.now()
      stopped.hidden = true
    } else {
      previous = f.phase
      f.phase = 'paused'
      stopped.hidden = false
      $('p').textContent =
        'Aim within ' +
        f.radius +
        ' m of center. Land below ' +
        f.sink +
        ' m/s down and ' +
        f.drift +
        ' m/s sideways. Release steering to slow drift. Hold the brake at the amber cue.'
      ac?.mix(f, 0)
      $('[data-command=resume]').focus()
    }
  }
  const bind = missionListener(controller.signal)
  bind(
    window,
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const key = keys[e.code]
      if (!key && !['Escape', 'KeyP'].includes(e.code)) return
      if (
        key &&
        (f.phase === 'paused' ||
          (e.code === 'Space' &&
            e.target instanceof Element &&
            e.target.matches('[data-command]:focus-visible')))
      )
        return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      if (key) hold(key, e.code)
      else toggle()
    },
    true,
  )
  bind(window, 'keyup', (e) => held.delete(e.code), true)
  bind(window, 'blur', () => {
    if (f.phase === 'flying') toggle()
  })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && f.phase === 'flying') toggle()
    },
    { signal: controller.signal },
  )
  for (const b of buttons) {
    bind(b, 'pointerdown', (e) => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      hold(required(b.dataset.key), e.pointerId)
    })
    bind(b, 'lostpointercapture', (e) => held.delete(e.pointerId))
    bind(b, 'pointerup', (e) => held.delete(e.pointerId))
    bind(b, 'pointercancel', (e) => held.delete(e.pointerId))
  }
  bind(host, 'click', (e) => {
    if (!(e.target instanceof Element)) return
    const cmd = e.target.closest('button')?.dataset.command
    if (cmd === 'pause' || cmd === 'resume') toggle()
    if (cmd === 'exit') exit()
  })
  function update() {
    const offset = projectedX(f, impactTime(f))
    const active = down('brake')
    const time = ignition(f) - [0.99, 0.59, 0.64][level]
    if (time <= 0 && !warning) {
      ac?.tone(880)
      ac?.tone(880, 0.14)
      warning = true
    }
    const now = warning
    const aim = Math.abs(offset) < f.radius * 0.48
    const steer = offset < 0 ? 'right' : 'left'
    const pct = Math.round((100 * f.fuel) / f.site.fuel)
    values.fuel.textContent = String(pct)
    values.y.textContent = f.y.toFixed(1)
    values.vy.textContent = (-f.vy).toFixed(1)
    values.vx.textContent = (Math.abs(f.vx) < 0.05 ? '' : f.vx > 0 ? '→' : '←') + Math.abs(f.vx).toFixed(1)
    values.x.textContent = (Math.abs(f.x) < 0.05 ? '' : f.x < 0 ? '→' : '←') + Math.abs(f.x).toFixed(1)
    for (const [key, ok] of [
      ['x', Math.abs(f.x) < f.radius],
      ['vx', Math.abs(f.vx) < f.drift],
      ['vy', -f.vy < f.sink],
      ['fuel', pct >= 20],
    ] as const) {
      values[key].dataset.safe = String(ok)
    }
    for (const b of buttons) {
      b.classList.toggle('pressed', down(required(b.dataset.key)))
      b.classList.toggle(
        'target',
        !level && !f.result && (b.dataset.key === 'brake' ? now : !aim && b.dataset.key === steer),
      )
    }
    host.style.setProperty('--tank', pct + '%')
    let status = now ? 'Brake now' : 'Brake in ' + time.toFixed(1) + ' s'
    let text = aim ? 'Release steering' : 'Steer ' + steer + ' ' + (steer === 'left' ? '←' : '→')
    let help = 'Set the dotted path between the green beacons'
    if (f.phase === 'ready') {
      status =
        (reserve > 0 ? '+' + Math.round(reserve * 15) + '% fuel · ' : '') +
        (best ? 'Best ' + best + ' / 100' : 'Landing approach')
      text = 'Hold ' + (steer === 'left' ? '←' : '→') + ' to begin'
      help = 'Aim between the beacons. Hold brake at the amber cue.'
    } else if (f.result) {
      status = f.result.success ? 'Contact confirmed' : 'Signal lost'
      text = f.result.headline
      help = ''
    } else if (!f.fuel) {
      status = 'Engine off'
      text = 'Fuel depleted'
      help = ''
    } else if (now) {
      status = aim ? 'On target' : 'Pad ' + Math.abs(f.x).toFixed(1) + ' m ' + (f.x < 0 ? 'right' : 'left')
      text = active ? 'Keep braking' : 'Hold brake'
      help = 'Touch down below ' + f.sink + ' m/s · Drift under ' + f.drift + ' m/s'
    } else if (active) {
      text = 'Release the brake'
      help = 'Coast to save fuel. Wait for the amber cue.'
    } else if (aim && !down('left') && !down('right')) {
      text = 'Coast to the burn'
      help = 'Keep the brake released until the cue'
    }
    if (!level && !f.result && f.fuel) {
      if (active && now && !aim) {
        text = 'Steer ' + steer + (steer === 'left' ? ' ←' : ' →')
        status = 'Keep braking'
      }
    }
    if (level && !f.result && f.fuel) {
      const deadline = ignition(f)
      status = level === 1 ? 'Canted engine · Right bias' : f.vent ? 'Vent crossed' : 'Ice plume at 12 m'
      text =
        f.phase === 'ready'
          ? 'Steer to begin'
          : active
            ? 'Thrust ' + Math.round(f.burn * 100) + '%'
            : deadline <= 0
              ? 'Burn limit'
              : 'Burn limit in ' + deadline.toFixed(1) + ' s'
      help =
        f.phase === 'ready'
          ? 'Brake before the limit. Leave time to trim drift.'
          : 'Sink < ' + f.sink + ' m/s · Drift < ' + f.drift + ' m/s'
    }
    cue.classList.toggle('urgent', now && !active && !f.result)
    caption.textContent = status
    headline.textContent = text
    hint.textContent = help
  }
  function render(ms: number) {
    const dt = last === undefined ? 0 : Math.min(0.15, Math.max(0, (ms - last) * 0.001))
    last = ms
    if (f.phase !== 'paused') {
      clock += dt
      if (f.phase === 'flying') {
        credit += dt
        while (credit >= 1 / 120) {
          advance(f, Number(down('right')) - Number(down('left')), down('brake'), 1 / 120)
          credit -= 1 / 120
        }
        if (f.result) {
          held.clear()
          pause.disabled = true
          if (f.result.success)
            [392, 493.88, 587.33, 783.99].forEach((hz, i) => ac?.tone(hz, i * 0.142, 0.95))
        }
      }
      if (f.result) elapsed += dt
      ac?.mix(f, elapsed)
      update()
      view?.draw(host.clientWidth, host.clientHeight, clock, elapsed)
      overlay($<HTMLCanvasElement>('.d-prediction'), f, view?.project)
      if (elapsed > 1.62 && f.result) return finish(f.result)
    }
    frame = requestAnimationFrame(render)
  }
  render(performance.now())
  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
    ac?.close().catch((error: unknown) => console.warn('Descent audio could not close', error))
    view?.dispose()
    host.remove()
  }
}

import type { Mission, CaptureResult } from '../campaign/types.ts'
import type { Approach, Alignment } from './flight.ts'
import { required } from '../required.ts'
import { missionListener } from '../campaign/listen.ts'
import { advance, alignment, approach } from './flight.ts'
import { instrument } from './station.ts'

const keys: Partial<Record<string, string>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'boost',
  KeyX: 'brake',
}
const buttons = { left: '←', up: '↑', down: '↓', right: '→' }
const amber = '#ffb359',
  green = '#7affda',
  red = '#ff795d'
const digits = (n: number) => n.toFixed(2)

function panel(port: Approach['port'], reserve: number) {
  return `<canvas class="ap-view"></canvas>
  <canvas class="ap-sight" aria-hidden="true"></canvas>
  <div class="ap-top">
    <div><small>MERIDIAN &nbsp; / &nbsp; DOCKING</small><strong>${port.name}</strong></div>
    <div class="ap-rcs"><small>RCS <b></b></small><div><i></i></div>${reserve > 0 ? '<span>+' + Math.round(20 * reserve) + '% launch reserve</span>' : ''}</div>
    <button class="ap-pause" aria-label="Pause docking">Ⅱ</button>
    <button class="ap-exit" aria-label="Exit docking">×</button>
  </div>
  <div class="ap-controls">
    <div class="ap-steer">${Object.entries(buttons)
      .map(
        ([action, symbol]) =>
          '<button data-jet="' + action + '" aria-label="Move ' + action + '">' + symbol + '</button>',
      )
      .join('')}</div>
    <div class="ap-axis">
      <button data-jet="boost">Thrust <kbd>Space</kbd></button>
      <button data-jet="brake">Brake <kbd>X</kbd></button>
    </div>
  </div>
  <div class="ap-instruments">
    <div><small>Range</small><strong class="ap-distance"></strong><span class="ap-time"></span></div>
    <div><small>Offset</small><strong class="ap-offset"></strong><span>≤ ${port.radius} m</span></div>
    <div><small>Closing</small><strong class="ap-speed"></strong><span>≤ ${port.limit} m/s</span></div>
  </div>
  <div class="ap-message">
    <strong></strong>
    <span></span>
    <button>Begin approach</button>
  </div>`
}

function drawSight(
  g: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  f: Approach,
  a: Alignment,
  point: { scale: number; x: number; y: number },
) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(2, devicePixelRatio)
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d)
    canvas.height = Math.round(h * d)
  }
  g.setTransform(d, 0, 0, d, (d * w) / 2, (d * h) / 2)
  g.clearRect(-w / 2, -h / 2, w, h)
  const r = Math.max(9, point.scale * f.port.radius)
  const fit = Math.max(1, Math.abs(point.x) / (w * 0.43), Math.abs(point.y) / (h * 0.24))
  const x = point.x / fit,
    y = point.y / fit
  g.lineWidth = 1.8
  g.shadowBlur = 4
  g.shadowColor = '#000'
  g.strokeStyle = '#fff'
  g.beginPath()
  for (let i = 0; i < 4; i++) {
    g.moveTo(6, 0)
    g.lineTo(19, 0)
    g.moveTo(r * Math.cos(0.23), r * Math.sin(0.23))
    g.arc(0, 0, r, 0.23, Math.PI / 2 - 0.23)
    g.rotate(Math.PI / 2)
  }
  g.stroke()
  // The cyan dot gives the stop position if the translation jets release now.
  if (Math.hypot(f.vx, f.vy) > 0.1 && f.fuel > 0) {
    const stop = (v: number) => ((v * Math.abs(v)) / 9) * point.scale
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(stop(f.vx), -stop(f.vy))
    g.strokeStyle = '#a3efff'
    g.stroke()
    g.beginPath()
    g.arc(stop(f.vx), -stop(f.vy), 3.5, 0, Math.PI * 2)
    g.fillStyle = '#a3efff'
    g.fill()
  }
  g.strokeStyle = a.centered ? green : amber
  g.beginPath()
  if (!a.centered) {
    g.setLineDash([3, 5])
    g.moveTo(0, 0)
    g.lineTo(x, y)
    g.stroke()
    g.setLineDash([])
  }
  g.beginPath()
  g.translate(x, y)
  if (fit > 1) {
    g.rotate(Math.atan2(y, x))
    g.moveTo(-9, -9)
    g.lineTo(3, 0)
    g.lineTo(-9, 9)
  } else {
    g.moveTo(0, -11)
    g.lineTo(11, 0)
    g.lineTo(0, 11)
    g.lineTo(-11, 0)
    g.closePath()
  }
  g.lineWidth = 2.5
  g.stroke()
}

function radio() {
  const ctx = new AudioContext()
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const wave = buffer.getChannelData(0)
  for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  src.buffer = buffer
  src.loop = true
  filter.frequency.value = 1100
  gain.gain.value = 0
  src.connect(filter).connect(gain).connect(ctx.destination)
  src.start()
  function tone(hz: number, length = 0.18, delay = 0, volume = 0.042, end = hz) {
    const osc = ctx.createOscillator(),
      amp = ctx.createGain()
    const start = ctx.currentTime + delay
    osc.frequency.setValueAtTime(hz, start)
    osc.frequency.exponentialRampToValueAtTime(end, start + length)
    amp.gain.setValueAtTime(volume, start)
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length)
    osc.connect(amp).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + length)
  }
  return {
    tone,
    jet(power: number) {
      gain.gain.setTargetAtTime(power, ctx.currentTime, 0.04)
    },
    dispose() {
      ctx.close().catch((error: unknown) => console.warn('Docking audio could not close', error))
    },
  }
}

export function mount(root: HTMLElement, { level, reserve, job, finish, exit, sound }: Mission) {
  const f = approach(level, reserve, job)
  const el = document.createElement('div')
  el.className = 'approach-game'
  el.innerHTML = panel(f.port, reserve)
  root.append(el)
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => required(el.querySelector<T>(q), q)
  if (job?.target) $('.ap-top small').textContent = job.target
  const scene = instrument($<HTMLCanvasElement>('.ap-view'), f.port, level === 2)
  const sight = $<HTMLCanvasElement>('.ap-sight'),
    pen = required(sight.getContext('2d'))
  const pause = $<HTMLButtonElement>('.ap-pause'),
    start = $('.ap-message button')
  const held = new Map<string | number, { action: string; until: number; released: boolean }>()
  const controller = new AbortController()
  const listen = missionListener(controller.signal)
  let warning = false,
    lastStill = 0
  let mode = 'ready',
    audio: ReturnType<typeof radio> | undefined,
    result: CaptureResult | undefined,
    nextFrame: number,
    lastTime: number,
    outcomeTime = 0,
    signal = '',
    lastPing = -1
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const jets = Array.from(el.querySelectorAll<HTMLElement>('[data-jet]'))
  function controls() {
    for (const b of jets)
      b.classList.toggle(
        'firing',
        [...held.values()].some((pulse) => pulse.action === b.dataset.jet),
      )
    audio?.jet(held.size && f.fuel ? 0.13 : 0)
  }
  function changeMode(next: 'ready' | 'flying' | 'paused' | 'done') {
    held.clear()
    mode = next
    controls()
    el.dataset.mode = next
    start.hidden = next !== 'ready' && next !== 'paused'
    start.textContent = next === 'paused' ? 'Resume' : 'Begin approach'
    pause.disabled = next === 'ready' || next === 'done'
    pause.textContent = next === 'paused' ? '▶' : 'Ⅱ'
    pause.setAttribute('aria-label', next === 'paused' ? 'Resume docking' : 'Pause docking')
    lastTime = performance.now()
    signal = ''
  }
  function begin() {
    if (sound && window.AudioContext) audio ??= radio()
    changeMode('flying')
    audio?.tone(550)
    audio?.tone(825, 0.25, 0.07)
    start.blur()
  }
  function toggle() {
    if (mode === 'paused') begin()
    else if (mode === 'flying') changeMode('paused')
  }
  function fire(id: string | number, action: string) {
    if (mode === 'ready') begin()
    if (mode !== 'flying') return
    held.set(id, { action, until: f.t + 0.09, released: false })
    controls()
  }
  function release(id: string | number) {
    const pulse = held.get(id)
    if (!pulse) return
    pulse.released = true
    if (f.t >= pulse.until) {
      held.delete(id)
      controls()
    }
  }
  listen(start, 'click', begin)
  listen(pause, 'click', toggle)
  listen($('.ap-exit'), 'click', exit)
  for (const btn of jets) {
    listen(btn, 'pointerdown', (e) => {
      e.preventDefault()
      btn.setPointerCapture(e.pointerId)
      fire(e.pointerId, required(btn.dataset.jet))
    })
    for (const event of ['pointerup', 'lostpointercapture', 'pointercancel'] as const)
      listen(btn, event, (e) => release(e.pointerId))
  }
  listen(window, 'keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
    const action = keys[e.code]
    if (!action && !['KeyP', 'Escape', 'Enter'].includes(e.code)) return
    if (
      e.code === 'Enter' &&
      e.target instanceof Element &&
      el.contains(e.target) &&
      e.target.tagName === 'BUTTON'
    )
      return
    e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Escape' && mode === 'ready') exit()
    else if (['KeyP', 'Escape'].includes(e.code)) toggle()
    else if ((e.code === 'Enter' || e.code === 'Space') && (mode === 'ready' || mode === 'paused')) begin()
    else if (action) fire(e.code, action)
  })
  listen(window, 'keyup', (e) => release(e.code))
  listen(window, 'blur', () => {
    if (mode === 'flying') changeMode('paused')
  })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && mode === 'flying') changeMode('paused')
    },
    { signal: controller.signal },
  )
  function cue(title: string, detail: string, color = '#fffcf5') {
    if (signal !== title) {
      signal = title
      if (title === 'Brake now') {
        audio?.tone(310, 0.23)
        audio?.tone(310, 0.23, 0.22)
      }
      if (title === 'On target' || title === 'Final approach') audio?.tone(740, 0.28)
    }
    $('.ap-message strong').textContent = title
    $('.ap-message strong').style.color = color
    $('.ap-message span').textContent = detail
  }
  function paint(a: Alignment, impact: number) {
    const point = scene.draw(f, a, impact)
    warning = !a.safe && (warning || f.range < a.brake + f.speed * 2.2)
    el.classList.toggle('ap-warning', !level && warning && mode === 'flying')
    drawSight(pen, sight, f, a, point)
    const fuel = Math.round((100 * f.fuel) / f.capacity)
    $('.ap-rcs b').textContent = fuel + '%'
    $('.ap-rcs i').style.width = fuel + '%'
    $('.ap-distance').textContent = f.range.toFixed(1) + ' m'
    $('.ap-speed').textContent = digits(f.speed) + ' m/s'
    $('.ap-speed').style.color = a.safe ? green : amber
    $('.ap-offset').textContent = digits(a.error) + ' m'
    $('.ap-offset').style.color = a.centered ? green : amber
    $('.ap-time').textContent = job?.mode === 1 ? f.t.toFixed(1) + ' s' : Math.ceil(100 - f.t) + ' s left'
    if (mode === 'ready')
      cue(
        'Line up with the ' + (level ? 'moving ' : '') + 'port',
        level
          ? 'WASD to translate · X to brake below ' + f.port.limit + ' m/s'
          : 'Move toward the diamond with arrows or WASD. Brake on cue.',
      )
    else if (mode === 'paused')
      cue('Approach paused', 'Move toward the diamond. Space accelerates, X brakes.')
    else if (mode === 'done' && result)
      cue(
        result.headline,
        result.success ? 'Latches locked. Pressure equalizing.' : 'Approach terminated.',
        result.success ? green : red,
      )
    else if (!f.fuel) cue('Out of propellant', 'Coasting on the last impulse.', red)
    else if (f.speed < 0.1) cue('Station keeping', 'Tap Thrust or Space to close the gap.', amber)
    else if (level)
      cue(
        a.centered ? 'On axis' : 'Offset ' + digits(a.error) + ' m',
        'Brake distance ' + Math.max(0, a.brake).toFixed(1) + ' m · Limit ' + f.port.limit + ' m/s',
        a.centered && a.safe ? green : amber,
      )
    else if (warning) cue('Brake now', 'Hold X or Brake. Release when speed turns green.', red)
    else if (!a.centered) cue('Move toward the diamond', 'Release the arrows to stop drifting.', amber)
    else if (!a.stable) cue('Arrest drift', 'Release the arrows to settle.', amber)
    else if (!a.safe) cue('Aligned • coast', 'Watch for the brake cue. Hold your position.', green)
    else if (f.range < 3) cue('Final approach', 'Hold alignment through contact.', green)
    else cue('On target', 'Coast to dock, or thrust and brake for a faster run.', green)
    if (mode === 'flying') {
      const ping = Math.floor(f.range)
      if (ping !== lastPing && ping < 6) audio?.tone(800 - 60 * ping)
      lastPing = ping
    }
  }
  function frame(now: number) {
    const elapsed = Math.max(0, Math.min((now - lastTime) / 1000, 0.2))
    lastTime = now
    if ((mode === 'ready' || mode === 'paused') && signal && now - lastStill < 250) {
      nextFrame = requestAnimationFrame(frame)
      return
    }
    if (mode === 'ready' || mode === 'paused') lastStill = now
    if (mode === 'flying') {
      // Register even a tap shorter than one frame as a vernier pulse.
      for (const [id, pulse] of held) if (pulse.released) release(id)
      const active = new Set([...held.values()].map((pulse) => pulse.action))
      const axes = {
        x: +active.has('right') - +active.has('left'),
        y: +active.has('up') - +active.has('down'),
        z: +active.has('boost') - +active.has('brake'),
      }
      let left = elapsed
      while (left > 0 && !result) {
        const dt = Math.min(1 / 120, left)
        result = advance(f, axes, dt)
        left -= dt
      }
      if (result) {
        changeMode('done')
        el.classList.add(result.success ? 'captured' : 'missed')
        audio?.tone(result.success ? 148 : 88, 0.64, 0, 0.28, 36)
        if (result.success) {
          audio?.tone(440, 1, 0.16, 0.07)
          audio?.tone(660, 1, 0.32, 0.07)
        }
      }
    }
    if (mode === 'done' && result) {
      outcomeTime += elapsed
      if (outcomeTime > 1.22) return finish(result)
    }
    const impact =
      mode === 'done' && result && !reduce ? (result.success ? 0.12 : 0.46) * Math.exp(-6 * outcomeTime) : 0
    paint(alignment(f), impact)
    nextFrame = requestAnimationFrame(frame)
  }
  changeMode('ready')
  frame(performance.now())
  return () => {
    controller.abort()
    cancelAnimationFrame(nextFrame)
    audio?.dispose()
    scene.dispose()
    el.remove()
  }
}

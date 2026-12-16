import type { Mission } from '../campaign/types.ts'
import type { Flight, Measurement } from '../flight/sim.ts'
import { required } from '../required.ts'
import { missionListener } from '../campaign/listen.ts'
import { ascent } from './flight.ts'
import { draw, resize } from '../render/scene.ts'
import { createSound } from '../app/sound.ts'
import { clamp } from '../flight/sim.ts'

let audio: ReturnType<typeof createSound> | undefined
const km = (m: number) => (m / 1000).toFixed(1) + ' km'
const speed = (m: number) => Math.round(m) + ' m/s'
const clock = (t: number) =>
  [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
const steps = ['Climb', 'Coast', 'Burn']
const markup = `
<div class="a-strip"><div><b class="a-chapter">01 &nbsp; / &nbsp; ASCENT</b><div class="a-name"></div></div>
<div class="a-steps">${steps.map((name, i) => '<span><i>0' + (i + 1) + '</i> ' + name + '</span>').join('')}</div>
<button class="a-pause" aria-label="Pause"><svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="M5 3h3v14H5zm7 0h3v14h-3z"/></svg></button></div>
<div class="a-data">
<div class="a-clock">T−03</div>
<small>Altitude</small><strong class="a-alt"></strong>
<small>Speed</small><strong class="a-speed"></strong>
<small>High point</small><strong class="a-apo"></strong>
<small class="a-tank"></small><strong class="a-fuel"></strong>
<div class="a-meter"><i></i></div>
</div>
<div class="a-plan">
<small class="a-goalLabel"></small>
<svg viewBox="0 0 204 115">
<path class="a-sky" d="M0 110 Q102 90 204 110 V115 H0Z"/>
<path class="a-goal" d="M0 22H204"/>
<path class="a-history"/><path class="a-trace"/>
<circle class="a-current" r="4"/>
</svg>
<small>Coast if cut now</small>
</div>
<div class="a-count"></div>
<div class="a-bottom">
<div class="a-guide">
<small class="a-status"></small><strong class="a-tip"></strong>
<div class="a-tape">
<div class="a-axis"><div class="a-band"></div><div class="a-needle"></div></div>
<div class="a-labels"><span></span><b></b><span></span></div>
</div>
</div>
<div class="a-controls">
<button class="a-left" aria-label="Pitch left"><span>◀</span><kbd>A</kbd></button>
<button class="a-right" aria-label="Pitch right"><kbd>D</kbd><span>▶</span></button>
<button class="a-action"><span></span><kbd>SPACE</kbd></button>
</div>
</div>
<div class="a-cover" hidden>
<div><small>Mission paused</small><h2>Flight on hold</h2>
<p>Follow the green band with A and D or drag the pitch scale. Separate boosters with Space. At ignition, hold Space to accelerate, then release in the green band.</p>
<button class="a-resume">Resume flight</button><button class="a-exit">Leave flight</button></div>
</div>`

export function mount(root: HTMLElement, options: Mission) {
  const game = ascent(options.config, options.level, options.job)
  const { s, route, controls } = game
  const panel = document.createElement('div')
  panel.className = 'ascentHUD'
  panel.innerHTML = markup
  root.append(panel)
  const el = (name: string) => required(panel.querySelector<HTMLElement>('.a-' + name), name)
  const marker = (name: 'current' | 'history' | 'trace') => required(panel.querySelector('.a-' + name), name)
  const write = (name: string, t: string) => {
    const node = el(name)
    if (node.textContent !== t) node.textContent = t
  }
  write('name', options.name || 'Kestrel I')
  if (options.job?.target) write('chapter', options.job.target)
  write('goalLabel', 'Target / ' + km(route.altitude))
  const trail: { t: number; alt: number }[] = []
  function plot(f: Flight, m: Measurement) {
    const x = (t: number) => 6 + (192 * t) / Math.max(270, f.t + 105)
    const y = (alt: number) => 100 - 78 * clamp(alt / route.altitude, 0, 1.25)
    if (!trail.length || f.t - trail[trail.length - 1].t > 1.5) trail.push({ t: f.t, alt: m.alt })
    const here = x(f.t) + ',' + y(m.alt)
    marker('current').setAttribute('cx', String(x(f.t)))
    marker('current').setAttribute('cy', String(y(m.alt)))
    marker('history').setAttribute(
      'd',
      'M' + trail.map((p) => x(p.t) + ',' + y(p.alt)).join(' L') + ' L' + here,
    )
    // Radial two-body motion after hypothetical cutoff, ignoring atmospheric drag.
    const angular = m.r * m.horizontal
    let r = m.r,
      vr = m.vr
    const gravity = () => (angular ** 2 / r - f.b.mu) / (r * r)
    let path = 'M' + here
    for (let t = f.t + 2; x(t) <= 200; t += 2) {
      vr += gravity()
      r += 2 * vr
      vr += gravity()
      path += ' L' + x(t) + ',' + y(r - f.b.R)
      if (r <= f.b.R) break
    }
    marker('trace').setAttribute('d', path)
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const handlers = new AbortController()
  const keys = new Set<string>()
  let raf: number,
    previous: number | undefined,
    credit = 0,
    elapsed = 0,
    finished = 0,
    active = true,
    drag: number | null = null,
    wasGreen = false,
    warning = false,
    previousPhase: string | undefined
  const listen = missionListener(handlers.signal, true)
  options.onFlight(s)
  function reset() {
    controls.burn = false
    keys.clear()
    drag = null
  }
  function pause(value: boolean) {
    if (game.result) return
    reset()
    s.pause = value
    el('cover').hidden = !value
    if (value) {
      audio?.mix(null)
      el('resume').focus()
    } else el('resume').blur()
    options.onFlight(s)
  }
  game.session.subscribe((e) => {
    if (e.type === 'launch') options.onFlight(s)
    if (!['orbit', 'notice'].includes(e.type)) audio?.cue(e.type)
  })
  function action() {
    if (s.pause || game.result) return
    if (game.phase === 'ready') {
      if (options.sound && window.AudioContext) {
        audio ??= createSound()
        audio.enable(true)
      }
      game.ignite()
    } else if (game.canStage()) game.stage()
    else if (game.phase === 'burn' || game.phase === 'coast') controls.burn = true
  }
  const directions: Record<string, number> = { a: -1, d: 1, arrowleft: -1, arrowright: 1 }
  listen(window, 'keydown', (e) => {
    const key = e.key.toLowerCase()
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (key === 'escape' || key === 'p') {
      e.preventDefault()
      if (!e.repeat) pause(!s.pause)
      return
    }
    if (s.pause) return
    if (key in directions || key === ' ' || (key === 'enter' && e.target === el('action'))) {
      e.preventDefault()
      if (e.repeat) return
      if (key === ' ' || key === 'enter') action()
      else keys.add(key)
    }
  })
  listen(window, 'keyup', (e) => {
    keys.delete(e.key.toLowerCase())
    if (e.key === ' ' || e.key === 'Enter') controls.burn = false
  })
  listen(window, 'blur', (e) => {
    if (e.target === window && game.phase !== 'ready') pause(true)
  })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) pause(true)
    },
    { signal: handlers.signal, capture: true },
  )
  listen(window, 'resize', resize)
  listen(el('pause'), 'click', () => pause(true))
  listen(el('resume'), 'click', () => pause(false))
  listen(el('exit'), 'click', options.exit)
  for (const [button, key] of [
    ['left', 'a'],
    ['right', 'd'],
    ['action', ' '],
  ]) {
    const node = el(button)
    listen(node, 'pointerdown', (e) => {
      node.setPointerCapture(e.pointerId)
      if (key === ' ') action()
      else keys.add(key)
    })
    listen(node, 'lostpointercapture', () => {
      if (key === ' ') controls.burn = false
      else keys.delete(key)
    })
    if (key === ' ')
      listen(node, 'click', (e) => {
        if (e.detail === 0 && (game.phase === 'ready' || game.canStage())) action()
      })
  }
  const tape = el('tape')
  function setAngle(e: PointerEvent) {
    const rect = el('axis').getBoundingClientRect()
    controls.angle = 90 * clamp((e.clientX - rect.left) / rect.width)
  }
  listen(tape, 'pointerdown', (e) => {
    if (game.phase !== 'climb') return
    drag = e.pointerId
    tape.setPointerCapture(drag)
    setAngle(e)
  })
  listen(tape, 'pointermove', (e) => {
    if (drag === e.pointerId) setAngle(e)
  })
  listen(tape, 'lostpointercapture', () => (drag = null))

  function gauge(pos: number, center: number, width: number, labels: string[]) {
    const lo = clamp(center - width),
      hi = clamp(center + width)
    el('band').style.left = lo * 100 + '%'
    el('band').style.width = (hi - lo) * 100 + '%'
    el('needle').style.left = clamp(pos) * 100 + '%'
    Array.from(el('labels').children).forEach((node, i) => (node.textContent = labels[i]))
  }
  function guide(status: string, tip: string, action: string | null, green = false) {
    write('status', status)
    write('tip', tip)
    el('action span').textContent = action || ''
    el('action').hidden = !action
    panel.classList.toggle('a-good', green)
    if (green && !wasGreen && game.phase !== 'climb') audio?.tone(885, 0.32, 0.06)
    wasGreen = green
  }
  function update() {
    const { phase } = game
    const f = s.f
    const staging = game.canStage()
    const count = phase === 'countdown'
    if (phase !== previousPhase) {
      if (phase === 'coast') {
        audio?.tone(440, 0.9, 0.045)
        audio?.tone(659, 0.9, 0.04, 0.1)
      }
      if (phase === 'burn') audio?.tone(220, 0.6, 0.06)
      previousPhase = phase
      wasGreen = false
    }
    if (game.deviation > 0.05 && !warning) {
      audio?.tone(330, 0.24, 0.07)
      audio?.tone(246, 0.32, 0.05, 0.19)
    }
    warning = game.deviation > 0.05
    panel.dataset.phase = phase
    panel.classList.toggle('a-stage', staging)
    panel.classList.toggle('a-danger', game.deviation > 0.05)
    write('count', count ? String(Math.ceil(s.count / 60)) : '')
    Array.from(el('steps').children).forEach((node, i) => {
      const index = ['climb', 'coast', 'burn'].indexOf(phase)
      node.classList.toggle('current', i === index)
      node.classList.toggle('done', i < index)
    })
    if (!f) {
      guide(
        'Terra   /   ' + km(route.altitude) + ' orbit',
        'Steer with A and D or drag the pitch scale. Follow the green band.',
        count ? null : 'Ignite',
      )
      return
    }
    const { m, target, dv, start } = game.guidance(f)
    write('clock', 'T+' + clock(f.t) + '   ' + s.warp + '×')
    write('alt', km(m.alt))
    write('speed', speed(m.v))
    write('apo', km(m.ap))
    write('tank', f.stages[0].name)
    const fuel = f.stages[0].fuel / f.stages[0].full
    write('fuel', Math.ceil(fuel * 100) + '%')
    el('meter i').style.transform = 'scaleX(' + fuel + ')'
    if (innerWidth > 940 && innerHeight > 610) plot(f, m)
    if (phase === 'climb' && !staging) {
      const gap = target - controls.angle
      const ok = Math.abs(gap) <= route.width
      const prompt =
        target === 0 && ok
          ? 'Hold vertical. Follow the band when it moves.'
          : ok
            ? 'Stay inside the green band'
            : gap > 0
              ? 'Pitch right  →'
              : '←  Pitch left'
      guide(
        game.deviation > 0.05
          ? 'Corridor limit   /   ' + Math.ceil((1 - game.deviation) * 100) + '% left'
          : 'Gravity turn   /   ' + Math.round(target) + '° east',
        prompt,
        null,
        ok,
      )
      gauge(controls.angle / 90, target / 90, route.width / 90, [
        '0°   UP',
        Math.round(controls.angle) + '°',
        'EAST   90°',
      ])
    } else if (staging) {
      if (f.stages[0].waiting || (f.stages[0].early && f.stages[0].airStart))
        guide('Ignition', 'Activate the next engine.', 'Ignite')
      else guide('Separation', 'Release the ' + f.stages[0].name.toLowerCase() + ' to shed mass.', 'Separate')
    } else if (phase === 'coast') {
      const ready = start <= route.width
      guide(
        'Coast   /   ignition ' + (start > 0 ? 'in ' + Math.ceil(start) + ' s' : 'now'),
        ready ? 'Hold to burn east and raise the low point' : 'Wait for green, then hold the burn.',
        'Hold to burn',
        ready,
      )
      gauge(0.75 - start / 120, 0.75, route.width / 120, [
        'COAST',
        speed(m.vt),
        start < -route.width ? 'LATE' : 'IGNITE',
      ])
    } else if (phase === 'burn') {
      const ready = Math.abs(dv) <= route.tolerance && f.orbit
      guide(
        'Insertion   /   target ' + speed(m.circular),
        ready
          ? 'Release now to cut thrust'
          : controls.burn
            ? 'Keep burning until green'
            : 'Hold to reach orbital speed',
        ready ? 'Release' : controls.burn ? 'Burning' : 'Hold to burn',
        ready,
      )
      const scale = (delta: number) =>
        0.76 - 0.76 * Math.sign(delta) * Math.sqrt(clamp(Math.abs(delta) / 1700))
      gauge(scale(dv), 0.76, 0.76 - scale(route.tolerance), [
        speed(m.vt),
        Math.abs(Math.round(dv)) + ' m/s ' + (dv >= 0 ? 'short' : 'over'),
        'CUT',
      ])
    }
  }
  function rate() {
    const f = s.f
    if (!f) return 1
    if (f.t - game.stagedAt < 1.7) return 1.3
    if (game.phase === 'climb') return f.t < 5 ? 1.6 : game.deviation > 0.1 ? 2 : 4 + options.level
    if (game.phase === 'coast') return game.canStage() ? 3 : game.guidance().start > 22 ? 13 : 4
    return game.guidance().dv < 35 ? 2.4 : 4
  }
  function frame(now: number) {
    const dt = Math.min(0.125, (now - (previous ?? now)) * 0.001)
    previous = now
    if (!s.pause) {
      elapsed += dt
      if (game.phase === 'climb') {
        const dir = [...keys].reduce((sum, key) => sum + directions[key], 0)
        controls.angle = clamp(controls.angle + clamp(dir, -1, 1) * dt * 21, 0, 90)
      }
      if (!game.result) {
        s.warp = rate()
        credit += dt * 60 * s.warp
        while (credit >= 1 && !game.result) {
          game.tick()
          credit--
        }
        audio?.mix(s.f)
        update()
      }
      if (game.result) {
        if (finished === 0) {
          audio?.mix(null)
          audio?.cue(game.result.success ? 'orbit' : 'impact')
          guide(
            game.result.success ? 'Mission complete' : 'Flight terminated',
            game.result.headline,
            null,
            game.result.success,
          )
        }
        finished += dt
        if (s.f?.end) s.breakup = finished
        if (finished > 1.4) {
          options.finish(game.result)
          return
        }
      }
      if (game.result) s.warp = 0
      if (!reduced) {
        const t = s.f?.t ?? 0
        const azimuth = s.f?.orbit ? -0.35 : Math.cos(t * 0.026) * 0.19 * clamp(t / 35)
        s.camera.azimuth += (azimuth - s.camera.azimuth) * (1 - Math.exp(-dt * 3))
        s.camera.zoom = s.zoom = 1 + clamp(t / 20) * 0.2
        s.camera.tilt = 0.048 * Math.sin(elapsed * 0.35)
      }
      draw(s, now / 1000)
    }
    if (active) raf = requestAnimationFrame(frame)
  }
  resize()
  raf = requestAnimationFrame(frame)
  return () => {
    active = false
    handlers.abort()
    cancelAnimationFrame(raf)
    audio?.mix(null)
    audio?.enable(false)
    panel.remove()
    if (game.result?.success) s.pause = true
    else options.onFlight(null)
  }
}

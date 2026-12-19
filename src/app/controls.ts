import { required } from '../required.ts'
import { clamp } from '../flight/orbital-math.ts'
import { nearbyActions } from '../flight/eva.ts'
import type { Point } from '../map/types.ts'
import { installedParts } from '../vehicle/inspection.ts'
import { hitPart } from '../render/part-inspection.ts'
import { pickPart } from '../vehicle/attachment.ts'
import { chart, canvas, w, h, pickEva, view } from '../render/scene.ts'
import type { Host, Navigation, WorkshopControls } from './controllers.ts'
import { aliases, axes, buttons, heldControls, translations } from './held-controls.ts'
import { createPartDrag } from './part-drag.ts'

interface Pointer extends Point {
  start: Point
  rotate: boolean
  moved?: boolean
  node: boolean
}
export function bindControls({
  s,
  action,
  send,
  fit,
  paint,
  zoom,
  notify,
  editNode,
  dirty,
}: Host<'s' | 'action' | 'send' | 'paint' | 'notify' | 'dirty'> &
  Pick<Navigation, 'zoom' | 'editNode'> &
  Pick<WorkshopControls, 'fit'>) {
  const { hold, release, releaseAll, flightThrottle } = heldControls({ s, send })
  const drag = createPartDrag({ s, paint, dirty, action, fit, notify })
  const pointers = new Map<number, Pointer>()
  let skipClick = false,
    pinch = 0,
    gesture: (Point & { d: number }) | undefined,
    lastTap: (Point & { id: string | number; time: number }) | null = null,
    wheelPan = false,
    lastWheel = -Infinity
  function inspect(point?: Point, direction = 1) {
    if (s.clean || s.view === 'map' || s.f?.eva || s.f?.fieldTrip || document.getElementById('pipeTool'))
      return
    const config = s.f?.hull ?? s.f?.config ?? s.config
    const items = installedParts(config, s.f?.capsule ? 0 : s.f?.stages.length)
    const hit = point && (s.view === 'build' ? pickPart(s, point, view) : view?.pick(point.x, point.y))
    const current = items.findIndex((p) => p.key === s.partMenu?.key)
    const start = current < 0 && direction < 0 ? 0 : current
    const item = point
      ? hitPart(items, point, hit, !view && s.view === 'pad')
      : items[(start + direction + items.length) % items.length]
    if (point && item) skipClick = true
    s.partMenu = item && { key: item.key, point: point && { x: point.x, y: point.y } }
    paint()
    dirty()
  }
  function closeMenu() {
    if (!s.evaMenu) return
    delete s.evaMenu
    paint()
  }
  function interact(id: string | null | undefined, point: Point) {
    if (!id || s.pause || !s.f?.walk) return
    s.evaMenu = { id, x: point.x, y: point.y, walk: s.f.walk }
    paint()
  }
  function clear() {
    releaseAll()
    pointers.clear()
    pinch = 0
    if (drag.active) drag.cancel()
  }
  function placementControl(a?: string) {
    return a === 'symmetry' || a === 'angleSnap'
  }
  function changePlacement(a: string, free: boolean) {
    action(a)
    drag.refresh(free, a === 'symmetry')
  }
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return
    const btn = e.target.closest<HTMLElement>('[data-do]')
    if (!btn) return
    if (skipClick && e.detail) {
      skipClick = false
      return
    }
    const a = btn.dataset.do
    if (!a) return
    if (placementControl(a)) return changePlacement(a, e.shiftKey)
    // Keyboard activation or a second touch can edit the workshop while
    // a pointer still holds meshes borrowed from the current vehicle.
    if (drag.active) drag.cancel()
    if (a === 'inspectParts') return inspect()
    if (a === 'previousPart') return inspect(undefined, -1)
    if (a === 'closeInspection') {
      delete s.partMenu
      return paint()
    }
    if (a === 'closeEvaMenu') return closeMenu()
    if (a === 'inspectEva' && s.evaMenu) {
      s.evaMenu.inspect = !s.evaMenu.inspect
      return paint()
    }
    if (btn.closest('.evaMenu')) {
      if (!s.f || !nearbyActions(s.f).some((item) => item.id === s.evaMenu?.id && item.action === a))
        return closeMenu()
      delete s.evaMenu
    }
    if (a === 'jump' && e.detail) return // Pointer presses jump immediately, including a second thumb.
    if (buttons[a]) {
      if (!e.detail) {
        hold(buttons[a], 'key-click')
        setTimeout(() => release('key-click'), 140)
      }
      return
    }
    action(a)
  })
  // Capture the committed value before the range preview clears on change.
  document.addEventListener(
    'change',
    (e) => {
      if (e.target instanceof HTMLInputElement && e.target.id === 'partFill')
        return action('tankFill-' + e.target.value + '-' + e.target.dataset.scope)
    },
    true,
  )
  document.addEventListener('change', (e) => {
    if (!(e.target instanceof HTMLSelectElement)) return
    if (e.target.id === 'world') {
      action('inspect-' + e.target.value)
      e.target.blur()
    }
  })
  document.addEventListener('input', (e) => {
    if (!(e.target instanceof HTMLInputElement)) return
    if (e.target.id === 'power') {
      send('throttle', Number(e.target.value) / 100)
      paint()
    }
    if (e.target.id === 'search') {
      s.search = e.target.value
      paint()
    }
  })
  document.addEventListener('keydown', (e) => {
    if (!(e.target instanceof Element)) return
    if (e.target.closest('[data-chat]')) return
    if (e.ctrlKey && e.key !== 'Control') release('ControlLeft')
    if (e.shiftKey && ['h', '+', '=', 'm'].includes(e.key.toLowerCase())) release('ShiftLeft')
    if (document.querySelector('dialog[open][data-kind="end"]') && e.key.toLowerCase() === 'f')
      return action('afterCrash')
    if (s.partMenu && e.key === 'Escape') {
      delete s.partMenu
      paint()
      return
    }
    if (e.target.closest('.partInspector') && e.target.matches('input')) return
    if (document.body.classList.contains('expedition') || e.target.matches('.planner input')) return
    if (
      document.querySelector('dialog')?.open ||
      e.target.matches('input:not([type=range]),select,[contenteditable]') ||
      (e.altKey && e.code !== 'Period' && e.code !== 'Comma')
    )
      return
    const k = e.key.toLowerCase()
    if (s.view === 'build' && !e.metaKey && !e.ctrlKey && (k === 'x' || k === 'c')) {
      if (!e.repeat) changePlacement(k === 'x' ? 'symmetry' : 'angleSnap', e.shiftKey)
      return
    }
    if (drag.active) {
      if (k === 'shift') drag.refresh(true)
      if (k === 'delete' && !e.repeat && drag.remove()) {
        e.preventDefault()
        skipClick = true
      }
      if (k === 'escape') {
        skipClick = true
        drag.cancel()
      }
      return
    }
    if (k === 'g' && !e.ctrlKey && !e.metaKey && !e.repeat) {
      inspect(undefined, e.shiftKey ? -1 : 1)
      return
    }
    if (k === ' ' && e.target.matches('button:focus-visible')) return
    if (
      s.evaMenu &&
      (k === 'escape' || k === ' ' || aliases[k] || axes[k] || ['b', 'r', 'm', 'p', 'h'].includes(k))
    ) {
      closeMenu()
      if (k === 'escape') return
    }
    if (s.view === 'pad' && s.f?.eva && !e.metaKey) {
      if (
        s.f.walk?.rcs &&
        (k === 'shift' || k === 'control' || k === 'c') &&
        (!e.ctrlKey || k === 'control')
      ) {
        if (!e.repeat) hold(k === 'shift' ? 'jetUp' : 'jetDown', k)
        return
      }
      if (!e.ctrlKey && !e.repeat) {
        if (k === 'r') return action('rcs')
        if (k === 'b' || k === 'e') {
          const item = nearbyActions(s.f).find(
            (item) => (item.action === 'eva' || item.action === 'endSurvey') === (k === 'b'),
          )
          if (item && !s.pause) action(item.action)
          return
        }
      }
    }
    if (!e.metaKey && (e.code === 'ControlLeft' || (e.code === 'ShiftLeft' && !e.ctrlKey)))
      return flightThrottle(e)
    if (e.metaKey || e.ctrlKey) {
      if (s.view === 'build' && k === 'z') {
        e.preventDefault()
        action(e.shiftKey ? 'redo' : 'undo')
      }
      return
    }
    if (k === ' ' || k.startsWith('arrow')) e.preventDefault()
    if (k === 'f3') {
      e.preventDefault()
      if (!e.repeat) action('debug')
      return
    }
    if (s.view === 'pad' && s.f && !s.f.landed && !s.f.docked && !s.f.capsule) {
      if (k === 'r' && !e.repeat) return action('rcs')
      if (s.f.rcs && !e.repeat && !(k === 'h' && e.shiftKey)) {
        const command = translations[k] ?? { u: 'j', o: 'l' }[k]
        if (command) return hold(command, k)
      }
    }
    if (k === 'h' && s.view === 'pad' && !e.repeat) return action('cinema')
    if (k === 'v' && s.view === 'pad' && !e.repeat) return action('telemetry')
    if (k === 'escape') {
      if (s.clean) return action('cinema')
      if (s.debug) return action('telemetry')
      if (s.showStages && document.querySelector('#stageRail')) return action('stageList')
      if (s.lightPanel) return action('lighting')
      if (s.conditions) return action('conditions')

      if (s.view === 'map') action('closeMap')
      else if (s.view !== 'pad') action('pad')
      else if (s.f) action('pause')
    }
    if (s.view === 'map' && (k === 'backspace' || k === '`')) {
      e.preventDefault()
      return action(s.f ? 'track' : 'inspect-' + s.site)
    }
    if (s.view === 'map' && aliases[k]) {
      const dx = k === 'arrowleft' ? -1 : k === 'arrowright' ? 1 : 0
      const dy = k === 'arrowup' ? -1 : k === 'arrowdown' ? 1 : 0
      if (e.shiftKey) chart.pan(-dx * 45, -dy * 45)
      else chart.rotate(dx * 28, dy * 28)
      dirty()
      return
    }
    if (k === '+' || k === '=' || k === '-') {
      action(k === '-' ? 'out' : 'in')
      return
    }
    if (e.repeat) return
    if (k === '[' || k === ']') return action(k === '[' ? 'previousShip' : 'nextShip')
    if (k === 'f') return action('tracking')
    if (k === '0') action('resetZoom')
    if (k === 'm') action(s.view === 'map' ? 'closeMap' : 'map')
    if (k === ' ' && s.view === 'pad') return action(s.f?.eva ? 'jump' : 'stage')
    // Accept the shifted characters too, since Left Shift also raises throttle.
    // Alt chooses physics warp. Read the key position, since Alt changes the
    // character on some layouts.
    const physics = e.altKey && ({ Period: 'physicsUp', Comma: 'physicsDown' } as const)[e.code]
    const warp =
      physics ||
      {
        '.': 'warpUp',
        '>': 'warpUp',
        ',': 'warpDown',
        '<': 'warpDown',
        '/': 'warpStop',
        '?': 'warpStop',
        t: 'warp',
      }[k]
    if (warp && s.view !== 'build') {
      // Firefox opens its quick find bar on slash.
      e.preventDefault()
      return action(warp)
    }
    if (!s.f) return
    if (axes[aliases[k] || k]) hold(aliases[k] || k, k)
    const a = { p: 'pause', x: 'cut', z: 'max' }[k]
    if (a) action(a)
  })
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') drag.refresh(false)
    if (e.code === 'ShiftLeft' || e.code === 'ControlLeft') release(e.code)
    release(e.key.toLowerCase())
  })
  window.addEventListener('resize', () => {
    closeMenu()
    if (drag.active) drag.cancel()
  })
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  required(document.querySelector('dialog')).addEventListener('beforetoggle', clear)
  const point = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY - canvas.getBoundingClientRect().top })
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (drag.active) return
      const { x, y } = point(e)
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1
      const dx = e.deltaX * unit,
        dy = e.deltaY * unit
      // Lock the gesture to one operation. Trackpads often report a few
      // pixels on the secondary axis and zero out one axis during inertia.
      if (e.timeStamp - lastWheel > 160) wheelPan = Math.abs(dx) > Math.abs(dy)
      lastWheel = e.timeStamp
      if (s.view === 'map' && !e.ctrlKey && (e.shiftKey || wheelPan)) {
        if (e.shiftKey && !dx) chart.pan(-dy, 0)
        else chart.pan(-dx, -dy)
        return
      }
      const sensitivity = e.ctrlKey ? 0.009 : s.view === 'map' ? 0.0023 : 0.0016
      zoom(Math.exp(-clamp(dy * sensitivity, -0.6, 0.6)), x, y)
    },
    { passive: false },
  )
  document.addEventListener('lostpointercapture', (e) => {
    drag.lostCapture(e.pointerId)
    // A browser gesture can steal capture without delivering pointerup.
    // Discard that contact so the next drag isn't treated as a pinch.
    pointers.delete(e.pointerId)
    if (pointers.size < 2) pinch = 0
  })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  function distance() {
    const [a, b] = pointers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target instanceof Element)) return
    if (s.evaMenu && !e.target.closest('.evaMenu')) closeMenu()
    const btn = e.target.closest('button')
    if (drag.active && !placementControl(btn?.dataset.do) && drag.resume(e, e.target)) return
    skipClick = false
    // Keep Space available for staging or jumping after a pointer interaction.
    if (btn?.dataset.do === 'pad' || (s.view === 'pad' && btn?.closest('#hud, header'))) e.preventDefault()
    if (btn?.dataset.do === 'jump' && e.button === 0 && !btn.disabled) return action('jump')
    const key = btn?.dataset.do && buttons[btn.dataset.do]
    if (btn && key) {
      btn.setPointerCapture(e.pointerId)
      hold(key, e.pointerId)
      return
    }
    const p = point(e)
    const routing = s.view === 'build' && e.target === canvas && document.getElementById('pipeTool')
    if (s.partMenu && e.target !== canvas && !e.target.closest('.partInspector') && !btn?.closest('.zoom')) {
      delete s.partMenu
      paint()
    }
    if (!routing && drag.begin(e, btn, p)) {
      // Keep the projected sockets fixed if a drag interrupts a zoom.
      s.zoom = s.camera.zoom
      return
    }
    if (e.target !== canvas) {
      lastTap = null
      return
    }
    canvas.setPointerCapture(e.pointerId)
    const node =
      s.view === 'map' &&
      e.button === 0 &&
      !e.shiftKey &&
      s.f?.node &&
      !s.f.node.armed &&
      chart.onMarker(p.x, p.y)
    pointers.set(e.pointerId, { ...p, node: !!node, start: p, rotate: e.button !== 1 && !e.shiftKey })
    if (pointers.size === 2) {
      pinch = distance()
      const [a, b] = pointers.values()
      gesture = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: pinch }
      for (const q of pointers.values()) {
        q.moved = true
        q.node = false
      }
    }
  })
  document.addEventListener('pointermove', (e) => {
    const p = point(e)
    if (drag.pointerId === e.pointerId) return drag.move(e, p)
    const old = pointers.get(e.pointerId)
    if (!old) {
      if (e.target === canvas && e.pointerType === 'mouse')
        canvas.style.cursor =
          s.view !== 'map'
            ? s.f?.eva && !s.clean && pickEva(p.x, p.y)
              ? 'pointer'
              : ''
            : chart.onMarker(p.x, p.y)
              ? 'grab'
              : chart.pickOrbit(p.x, p.y) !== undefined
                ? 'crosshair'
                : chart.hit(p.x, p.y) != null
                  ? 'pointer'
                  : ''
      return
    }
    canvas.style.cursor = ''
    const dx = p.x - old.x,
      dy = p.y - old.y
    if (!old.moved && Math.hypot(p.x - old.start.x, p.y - old.start.y) <= 4) return
    old.moved = true
    lastTap = null
    Object.assign(old, p)
    if (pointers.size === 2) {
      const [a, b] = pointers.values(),
        d = distance()
      if (d && pinch) {
        if (s.view === 'map') {
          const x = (a.x + b.x) / 2,
            y = (a.y + b.y) / 2
          // Contacts arrive separately. A symmetric pinch can temporarily
          // move the midpoint by half the change in finger separation.
          if (chart.following === null) chart.pan(dx / 2, dy / 2, x - dx / 2, y - dy / 2)
          else if (
            gesture &&
            Math.hypot(x - gesture.x, y - gesture.y) > Math.max(14, 0.6 * Math.abs(d - gesture.d))
          )
            chart.pan(x - gesture.x, y - gesture.y, gesture.x, gesture.y)
          zoom(d / pinch, x, y, true)
        } else zoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2)
      }
      pinch = d
      return
    }
    if (s.view === 'map') {
      if (old.node) {
        const a = chart.pickOrbit(p.x, p.y, 90)
        if (a !== undefined && s.f?.node) editNode('angle', a)
        canvas.style.cursor = 'grabbing'
      } else if (old.rotate) chart.rotate(dx, dy)
      else chart.pan(dx, dy, p.x - dx, p.y - dy)
    } else {
      const speed = clamp(Math.PI / Math.min(w, h), 0.0035, 0.007)
      s.camera.azimuth -= dx * speed
      if (dy) {
        const min = s.camera.minTilt ?? -1.45,
          max = s.camera.maxTilt ?? 1.5
        s.camera.tilt = clamp(clamp(s.camera.tilt, min, max) + dy * speed, min, max)
      }
    }
    dirty()
  })
  for (const name of ['pointerup', 'pointercancel'] as const)
    document.addEventListener(name, (e) => {
      release(e.pointerId)
      const old = pointers.get(e.pointerId)
      pointers.delete(e.pointerId)
      if (drag.pointerId === e.pointerId) {
        if (e.target instanceof Element && placementControl(e.target.closest('button')?.dataset.do)) return
        if (drag.finish(e, point(e))) skipClick = true
        else if (name === 'pointerup' && (e.pointerType !== 'mouse' || s.partMenu) && e.target === canvas)
          inspect(point(e))
      } else if (name === 'pointerup' && old && !old.moved) {
        if (s.view === 'build' && e.button === 0 && document.getElementById('pipeTool')) {
          const i = s.bay?.pickPort?.(old.x, old.y)
          document.querySelector<HTMLButtonElement>('.pipeOverlay [data-port="' + i + '"]')?.click()
          return
        }
        if (s.clean) return action('cinema')
        if (s.f?.eva && s.view === 'pad' && e.button === 0) return interact(pickEva(old.x, old.y), old)
        if (s.view !== 'map' && (e.button === 0 || e.button === 2)) return inspect(old)
        if (s.view === 'map') {
          if (e.button !== 0 || e.shiftKey) return
          const id = chart.hit(old.x, old.y)
          const now = performance.now()
          // A first tap may already have moved the object away from the
          // original pointer before the second tap arrives.
          if (lastTap && now - lastTap.time < 420 && Math.hypot(old.x - lastTap.x, old.y - lastTap.y) < 18) {
            const key = lastTap.id
            lastTap = null
            return action('magnify-' + key)
          }
          if (chart.onMarker(old.x, old.y) && s.f?.node) return action('showNode')
          if (typeof id !== 'string') {
            const angle = chart.pickOrbit(old.x, old.y, e.pointerType === 'touch' ? 14 : 10)
            if (angle !== undefined) return editNode('angle', angle)
          }
          lastTap = id == null ? null : { id, time: now, x: old.x, y: old.y }
          if (id != null) action('select-' + id)
        }
      }
    })
}

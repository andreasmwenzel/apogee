import { assembleAt, sockets, pickPart } from '../vehicle/attachment.js'
import { spine, partOf, drop } from '../vehicle/assembly.js'
import { parts } from '../vehicle/parts.js'
import { chart, canvas, view, w, h } from '../render/scene.js'
import { available } from '../vehicle/parts.js'
import { clamp } from '../flight/sim.js'

const axes = {
  a: ['steer', -1],
  d: ['steer', 1],
  q: ['yaw', 1],
  e: ['yaw', -1],
  j: ['bank', -1],
  l: ['bank', 1],
  w: ['trim', 1],
  s: ['trim', -1],
}
const aliases = { arrowleft: 'a', arrowright: 'd', arrowup: 'w', arrowdown: 's' }
const buttons = {
  walkUp: 'w',
  walkDown: 's',
  walkLeft: 'a',
  walkRight: 'd',
  ccw: 'a',
  cw: 'd',
  yawL: 'q',
  yawR: 'e',
  rollL: 'j',
  rollR: 'l',
}
export function bindControls({ s, action, send, fit, paint, zoom, notify, editNode, dirty }) {
  const $ = (q) => document.querySelector(q),
    list = available(),
    pointers = new Map(),
    pressed = new Map()
  let partDrag,
    skipClick = false,
    pinch = 0,
    gesture,
    lastTap,
    wheelPan = false,
    lastWheel = -Infinity
  function hold(key, id) {
    const [type, value] = axes[key]
    pressed.set(id, { type, value })
    send(type, value)
  }
  function release(id) {
    const key = pressed.get(id)
    if (!key) return
    pressed.delete(id)
    send(key.type, [...pressed.values()].reverse().find((v) => v.type === key.type)?.value || 0)
  }
  function clear() {
    for (const id of pressed.keys()) release(id)
    pointers.clear()
    pinch = 0
    if (partDrag) endDrag()
  }
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-do]')
    if (!btn) return
    if (skipClick && e.detail) {
      skipClick = false
      return
    }
    const a = btn.dataset.do
    if (buttons[a]) {
      if (!e.detail) {
        hold(buttons[a], 'key-click')
        setTimeout(() => release('key-click'), 140)
      }
      return
    }
    action(a)
  })
  document.addEventListener('change', (e) => {
    if (e.target.id === 'world') {
      action('inspect-' + e.target.value)
      e.target.blur()
    }
  })
  document.addEventListener('input', (e) => {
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
    if ($('dialog[open][data-kind="end"]') && e.key.toLowerCase() === 'f') return action('afterCrash')
    if (document.body.classList.contains('expedition') || e.target.matches('.planner input')) return
    if ($('dialog').open || e.target.matches('input:not([type=range]),select,[contenteditable]') || e.altKey)
      return
    const k = e.key.toLowerCase()
    if (partDrag) {
      if (k === 'escape') {
        skipClick = true
        endDrag()
      }
      return
    }
    if (k === ' ' && e.target.matches('button:focus-visible')) return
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
    if (k === 'h' && s.view === 'pad' && s.f && !e.repeat) return action('cinema')
    if (k === 'v' && s.view === 'pad' && s.f && !e.repeat) return action('telemetry')
    if (s.view === 'build' && k === 'x' && !e.repeat && !partDrag) return action('symmetry')
    if (k === 'escape') {
      if (s.clean) return action('cinema')
      if (s.debug) return action('debug')
      if (s.lightPanel) return action('lighting')
      if (s.conditions) return action('conditions')

      if (s.count) action('cancel')
      else if (s.view === 'map') action('closeMap')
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
    if (k === ' ' && s.view === 'pad') action(s.f ? 'stage' : 'launch')
    if (!s.f) return
    if (k === 'e' && s.f.eva && s.f.b.id === 2 && s.view === 'pad') return action('sample')
    if (axes[aliases[k] || k]) hold(aliases[k] || k, k)
    const a = { p: 'pause', t: 'warp', x: 'cut', z: 'max' }[k]
    if (a) action(a)
  })
  document.addEventListener('keyup', (e) => release(e.key.toLowerCase()))
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  $('dialog').addEventListener('beforetoggle', clear)
  const point = (e) => ({ x: e.clientX, y: e.clientY - canvas.getBoundingClientRect().top })
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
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
  canvas.addEventListener('lostpointercapture', (e) => {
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
  function movePart(p) {
    const d = partDrag,
      { part, source } = d
    if (!d.moving) {
      if (Math.hypot(p.x - d.x, p.y - d.y) < 6 || !s.bay) return
      d.moving = true
      d.targets = sockets(s, part, view, source)
      s.dragSource = !!source
      s.dragPart = part
      paint()
      const layer = $('#attachmentNodes')
      for (const t of d.targets) {
        const dot = document.createElement('i')
        dot.style.left = t.x + 'px'
        dot.style.top = t.y + 'px'
        dot.title = t.label
        dot.dataset.node = t.label
        layer.append(dot)
        t.dot = dot
      }
    }
    const target = $('#mount-target'),
      ghost = $('#part-ghost')
    if (!target) return
    let best,
      dist = Infinity
    const box = $('.library').getBoundingClientRect()
    const inside =
      p.x >= box.left &&
      p.x <= box.right &&
      p.y + canvas.getBoundingClientRect().top >= box.top &&
      p.y + canvas.getBoundingClientRect().top <= box.bottom
    const overBay =
      !inside &&
      p.x > 0 &&
      p.x < w &&
      p.y > 0 &&
      p.y < h &&
      p.x < ($('.summary').getBoundingClientRect().left || w)
    for (const t of d.targets) {
      const delta = Math.hypot(t.x - p.x, t.y - p.y)
      if (overBay && delta < dist && delta < t.r) {
        dist = delta
        best = t
      }
    }
    const surface = ['utility', 'boost', 'fins'].includes(part.slot)
    if (overBay && surface) {
      const hit = pickPart(s, p, view)
      if (hit?.slot === 'tank' && hit.sideIndex == null) {
        best = {
          ...p,
          point: { host: hit.node, angle: hit.angle, at: hit.at },
          label: part.slot === 'utility' ? 'Surface' : 'Radial mount',
        }
      }
    }
    const remove = source && inside
    const draft = remove
      ? drop(s.config, source.i, source.j, source.engine)
      : assembleAt(s.config, part, best?.point, s.symmetry, source)
    d.hit = { draft }
    d.valid = !!draft
    if (!surface && d.last !== best) {
      s.preview = draft
      d.last = best
      dirty()
    }
    for (const t of d.targets) t.dot.classList.toggle('snap', t === best && !!draft)
    target.hidden = !best || !draft
    ghost.hidden = false
    target.style.left = (best?.x ?? p.x) + 'px'
    target.style.top = (best?.y ?? p.y) + 'px'
    target.classList.toggle('valid', !!draft)
    ghost.style.left = Math.min(w - 164, p.x + 14) + 'px'
    ghost.style.top = Math.min(h - 65, p.y + 14) + 'px'
    ghost.classList.toggle('valid', !!draft)
    ghost.querySelector('span').textContent = remove ? 'Remove ' + part.name : draft ? best.label : part.name
  }
  function endDrag() {
    partDrag = null
    s.dragPart = null
    s.preview = null
    if ($('#mount-target')) {
      $('#mount-target').hidden = true
      $('#part-ghost').hidden = true
      $('#attachmentNodes').replaceChildren()
      paint()
      dirty()
    }
  }
  document.addEventListener('pointerdown', (e) => {
    skipClick = false
    const btn = e.target.closest('button')
    const key = buttons[btn?.dataset.do]
    if (key) {
      btn.setPointerCapture(e.pointerId)
      hold(key, e.pointerId)
      return
    }
    const p = point(e)
    if (s.view === 'build' && e.button === 0 && !e.shiftKey && (btn?.dataset.source || e.target === canvas)) {
      const hit = e.target === canvas ? pickPart(s, p, view) : null
      const source = btn?.dataset.source?.split('-')
      const i = source ? Number(source[0]) : hit?.node
      const j = source?.[1] != null ? Number(source[1]) : hit?.sideIndex
      const n = spine(s.config)[i]
      if (n) {
        const node = j == null ? n : n.sides[j]
        const engine = !!(hit?.branchEngine || source?.[2])
        const part = engine ? parts.engine[node.engine] : partOf(node)
        ;(btn ?? canvas).setPointerCapture(e.pointerId)
        partDrag = { ...p, part, source: { i, j, engine, part: node }, id: e.pointerId }
        return
      }
    }
    if (btn?.dataset.part && !btn.disabled) {
      btn.setPointerCapture(e.pointerId)
      partDrag = { ...p, part: list.find((v) => v.id === btn.dataset.part), id: e.pointerId }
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
    pointers.set(e.pointerId, { ...p, node, start: p, rotate: e.button !== 1 && !e.shiftKey })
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
    if (partDrag?.id === e.pointerId) {
      movePart(p)
      return
    }
    const old = pointers.get(e.pointerId)
    if (!old) {
      if (e.target === canvas && e.pointerType === 'mouse')
        canvas.style.cursor =
          s.view !== 'map'
            ? ''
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
          else if (Math.hypot(x - gesture.x, y - gesture.y) > Math.max(14, 0.6 * Math.abs(d - gesture.d)))
            chart.pan(x - gesture.x, y - gesture.y, gesture.x, gesture.y)
          zoom(d / pinch, x, y, true)
        } else zoom(d / pinch)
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
  for (const name of ['pointerup', 'pointercancel'])
    document.addEventListener(name, (e) => {
      release(e.pointerId)
      const old = pointers.get(e.pointerId)
      pointers.delete(e.pointerId)
      if (partDrag?.id === e.pointerId) {
        const { part, moving, valid, hit, source } = partDrag
        endDrag()
        if (!moving && source && name === 'pointerup') action('category-' + part.slot)
        if (moving && name === 'pointerup') {
          skipClick = true
          if (valid) fit(part, hit)
          else if (!source) notify('No compatible attachment point')
        }
      } else if (name === 'pointerup' && old && !old.moved) {
        if (s.clean) return action('cinema')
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

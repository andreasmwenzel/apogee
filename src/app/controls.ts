import type { Part, Design } from '../vehicle/parts.ts'
import type { DragSource, Loose } from '../vehicle/loose.ts'
import type { Socket } from '../vehicle/attachment.ts'
import type { Draft } from './profile.ts'
import { required } from '../required.ts'
import type { ControlAxis, Host, Navigation, WorkshopControls } from './controllers.ts'

import { assembleAt, sockets, pickPart, pickFigure } from '../vehicle/attachment.ts'
import { canPark, lift, looseNode, stackSource } from '../vehicle/loose.ts'
import { spine, partOf, geometry, surfaceHost } from '../vehicle/assembly.ts'
import { parts } from '../vehicle/parts.ts'
import { nearbyActions } from '../flight/eva.ts'
import { chart, canvas, view, draw, w, h, pickEva } from '../render/scene.ts'
import { available } from '../vehicle/parts.ts'
import { clamp } from '../flight/sim.ts'

interface Position {
  x: number
  y: number
}
interface Pointer extends Position {
  start: Position
  rotate: boolean
  moved?: boolean
  node: boolean
}
interface Drag extends Position {
  id: number
  part: Part
  source?: DragSource
  dx?: number
  dy?: number
  touch?: boolean
  moving?: boolean
  carried?: boolean
  section?: Pick<Loose, 'node' | 'tail'>
  connector?: HTMLElement
  half?: number
  targets?: Socket[]
  pointer?: Position
  lifted?: Design
  remaining?: Loose[]
  hit?: (Partial<Draft> & { draft: Design }) | null
}

type InputId = string | number
const axes: Partial<Record<string, [ControlAxis, number]>> = {
  forward: ['surge', 1],
  aft: ['surge', -1],
  port: ['heave', -1],
  starboard: ['heave', 1],
  dorsal: ['slide', -1],
  ventral: ['slide', 1],
  jetUp: ['lift', 1],
  jetDown: ['lift', -1],
  a: ['steer', -1],
  d: ['steer', 1],
  q: ['yaw', 1],
  e: ['yaw', -1],
  j: ['bank', -1],
  l: ['bank', 1],
  w: ['trim', 1],
  s: ['trim', -1],
}
const aliases: Partial<Record<string, string>> = {
  arrowleft: 'a',
  arrowright: 'd',
  arrowup: 'w',
  arrowdown: 's',
}
const translations: Partial<Record<string, string>> = {
  h: 'forward',
  n: 'aft',
  j: 'port',
  l: 'starboard',
  i: 'dorsal',
  k: 'ventral',
}
const buttons: Partial<Record<string, string>> = {
  ...Object.fromEntries(
    Object.values(translations)
      .filter((k) => k != null)
      .map((k) => [k, k]),
  ),
  jetUp: 'jetUp',
  jetDown: 'jetDown',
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
  const $ = (q: string) => document.querySelector<HTMLElement>(q),
    list = available(),
    pointers = new Map<number, Pointer>(),
    pressed = new Map<InputId, { type: ControlAxis; value: number }>()
  let partDrag: Drag | null = null,
    pendingThrottle: { id: string; timer: ReturnType<typeof setTimeout> } | null = null,
    skipClick = false,
    pinch = 0,
    gesture: (Position & { d: number }) | undefined,
    lastTap: (Position & { id: string | number; time: number }) | null = null,
    wheelPan = false,
    lastWheel = -Infinity
  function hold(key: string, id: InputId) {
    const axis = axes[key]
    if (!axis) return
    const [type, value] = axis
    pressed.set(id, { type, value })
    send(type, value)
  }
  function release(id: InputId) {
    if (pendingThrottle?.id === id) cancelThrottle()
    const key = pressed.get(id)
    if (!key) return
    pressed.delete(id)
    send(key.type, [...pressed.values()].reverse().find((v) => v.type === key.type)?.value || 0)
  }
  function cancelThrottle() {
    clearTimeout(pendingThrottle?.timer)
    pendingThrottle = null
  }
  function flightThrottle(e: KeyboardEvent) {
    const id = e.code
    const flight = s.f
    const active = () =>
      s.view === 'pad' &&
      s.f === flight &&
      flight &&
      !s.pause &&
      !flight.landed &&
      !flight.docked &&
      !flight.capsule &&
      !flight.eva
    if (e.repeat || !active()) return
    // Give Shift+H and browser shortcuts a chance to resolve before a
    // modifier alone takes manual control and cancels a guided burn.
    cancelThrottle()
    const timer = setTimeout(() => {
      pendingThrottle = null
      if (active()) hold(id === 'ShiftLeft' ? 'w' : 's', id)
    }, 85)
    pendingThrottle = { id, timer }
  }
  function closeMenu() {
    if (!s.evaMenu) return
    delete s.evaMenu
    paint()
  }
  function interact(id: string | null | undefined, point: Position) {
    if (!id || s.pause || !s.f?.walk) return
    s.evaMenu = { id, x: point.x, y: point.y, walk: s.f.walk }
    paint()
  }
  function clear() {
    cancelThrottle()
    for (const id of pressed.keys()) release(id)
    pointers.clear()
    pinch = 0
    if (partDrag) endDrag()
  }
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return
    const btn = e.target.closest<HTMLElement>('[data-do]')
    if (!btn) return
    if (skipClick && e.detail) {
      skipClick = false
      return
    }
    // A pointer click must not leave Space bound to the last EVA button.
    if (e.detail && s.f?.eva) btn.blur()
    const a = btn.dataset.do
    if (!a) return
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
    if (e.ctrlKey && e.key !== 'Control') release('ControlLeft')
    if (e.shiftKey && ['h', '+', '=', 'm'].includes(e.key.toLowerCase())) release('ShiftLeft')
    if ($('dialog[open][data-kind="end"]') && e.key.toLowerCase() === 'f') return action('afterCrash')
    if (document.body.classList.contains('expedition') || e.target.matches('.planner input')) return
    if (
      document.querySelector('dialog')?.open ||
      e.target.matches('input:not([type=range]),select,[contenteditable]') ||
      e.altKey
    )
      return
    const k = e.key.toLowerCase()
    if (partDrag) {
      if (k === 'shift' && partDrag.moving) movePart(required(partDrag.pointer), true)
      if (k === 'escape') {
        skipClick = true
        endDrag()
      }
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
    if (k === 'h' && s.view === 'pad' && s.f && !e.repeat) return action('cinema')
    if (k === 'v' && s.view === 'pad' && s.f && !e.repeat) return action('telemetry')
    if (s.view === 'build' && k === 'x' && !e.repeat && !partDrag) return action('symmetry')
    if (k === 'escape') {
      if (s.clean) return action('cinema')
      if (s.debug) return action('debug')
      if (s.showStages && $('#stageRail')) return action('stageList')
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
    if (k === ' ' && s.view === 'pad') return action(s.f?.eva ? 'jump' : s.f ? 'stage' : 'launch')
    if (!s.f) return
    if (axes[aliases[k] || k]) hold(aliases[k] || k, k)
    // Accept the shifted characters too, since Left Shift also raises throttle.
    const warp = {
      '.': 'warpUp',
      '>': 'warpUp',
      ',': 'warpDown',
      '<': 'warpDown',
      '/': 'warpStop',
      '?': 'warpStop',
    }[k]
    if (warp) {
      // Firefox opens its quick find bar on slash.
      e.preventDefault()
      return action(warp)
    }
    const a = { p: 'pause', t: 'warp', x: 'cut', z: 'max' }[k]
    if (a) action(a)
  })
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Shift' && partDrag?.moving) movePart(required(partDrag.pointer), false)
    if (e.code === 'ShiftLeft' || e.code === 'ControlLeft') release(e.code)
    release(e.key.toLowerCase())
  })
  window.addEventListener('resize', closeMenu)
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  required($('dialog')).addEventListener('beforetoggle', clear)
  const point = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY - canvas.getBoundingClientRect().top })
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (partDrag) return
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
    if (partDrag?.id === e.pointerId && !partDrag.carried) endDrag()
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
  function movePart(p: Position, free: boolean) {
    if (!partDrag || !s.bay) return
    const d = partDrag,
      { part, source } = d
    if (!d.moving) {
      if ((!d.carried && Math.hypot(p.x - d.x, p.y - d.y) < 6) || !s.bay) return
      d.moving = true
      d.targets = sockets(s, part, view, source)
      const node = looseNode(part, source, s.symmetry)
      d.section = node && { node, ...(source?.tail?.length ? { tail: source.tail } : {}) }
      if (node?.sides && part.slot !== 'separator') {
        const nodes = [node, ...(source?.tail ?? [])]
        d.half = (geometry({ nodes }).height * s.bay.unit) / 2
        // Catalog parts are held by their connecting end. Parts already in
        // the bay retain the point at which the player grabbed them.
        if (!source && spine(s.config).length) d.dy = part.slot === 'pod' ? -d.half : d.half
      }
      d.remaining = source?.loose ? s.loose.filter((item) => item !== source.loose) : s.loose
      d.lifted = lift(s.config, source)
      s.dragSource = source
      s.dragPart = part
      paint()
      const layer = required($('#attachmentNodes'))
      if (d.half && d.targets.some((t) => t.joint)) {
        d.connector = document.createElement('i')
        d.connector.className = 'connector'
        layer.append(d.connector)
      }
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
    d.pointer = p
    const target = $('#mount-target'),
      ghost = $('#part-ghost')
    if (!target || !ghost || !d.targets || !d.lifted || !d.remaining) return
    let best: Socket | undefined,
      dist = Infinity
    const box = required($('.library')).getBoundingClientRect()
    const inside =
      p.x >= box.left &&
      p.x <= box.right &&
      p.y + canvas.getBoundingClientRect().top >= box.top &&
      p.y + canvas.getBoundingClientRect().top <= box.bottom
    const { space } = s.bay
    const overBay =
      p.x >= space.left &&
      p.x <= space.left + space.width &&
      p.y >= space.top &&
      p.y <= space.top + space.height
    const x = p.x + (d.dx ?? 0)
    const y = p.y + (d.dy ?? 0)
    const root = source?.i === 0 && source.j == null
    const radius = d.touch ? 26 : 17
    const tip = y + (part.slot === 'pod' ? 1 : -1) * (d.half ?? 0)
    const surface = ['utility', 'boost', 'fins', 'chute'].includes(part.slot)
    if (overBay && !free) {
      for (const t of d.targets) {
        const axial = d.half && t.joint
        const delta = Math.hypot(t.x - (axial ? x : p.x), t.y - (axial ? tip : p.y))
        if (delta < dist && delta < (t.point.replace != null ? 32 : radius)) {
          dist = delta
          best = t
        }
      }
      if (surface) {
        const hit = pickPart(s, p, view)
        if (hit && surfaceHost(hit.slot, part) && hit.sideIndex == null) {
          best = {
            ...p,
            point: { host: hit.node, angle: hit.angle, at: hit.at },
            label: part.slot === 'chute' ? 'Pod mount' : part.slot === 'utility' ? 'Surface' : 'Radial mount',
          }
        }
      }
    }
    const remove = source && inside
    const draft = assembleAt(s.config, part, best?.point, s.symmetry, source)
    const park = overBay && !best && canPark(part)
    const frame = { dx: 0, dy: 0, ...s.bayFrame, height: s.bay.frameHeight }
    d.hit = null
    if (remove || draft) {
      d.hit = { draft: remove ? d.lifted : required(draft), loose: d.remaining }
      if (remove && root) d.hit.bayFrame = null
      else if (source?.i != null && source.j == null) d.hit.bayFrame = frame
    } else if (park && root) {
      const dx = (s.bay.dx + p.x - d.x) / space.width
      const dy = (s.bay.dy + p.y - d.y) / space.height
      d.hit = { draft: s.config, bayFrame: { ...frame, dx, dy } }
    } else if (park && d.section) {
      const item = {
        ...d.section,
        x: clamp((x - space.left) / space.width, 0, 1),
        y: clamp((y - space.top) / space.height, 0, 1),
      }
      d.hit = { draft: d.lifted, loose: [...d.remaining, item] }
      if (source?.i != null && source.j == null) d.hit.bayFrame = frame
    }
    // Only the held section follows the pointer. A highlighted socket is a
    // proposed connection until release, never a live rebuild of the ship.
    s.floating = canPark(part) && d.section ? { ...d.section, x, y } : null
    if (d.connector) {
      d.connector.style.left = x + 'px'
      d.connector.style.top = tip + 'px'
      d.connector.hidden = !!draft || free
    }
    dirty()
    for (const t of d.targets) {
      if (!t.dot) continue
      t.dot.hidden = free
      t.dot.classList.toggle('snap', t === best && !!draft)
    }
    target.hidden = !best || !draft
    ghost.hidden = false
    target.style.left = (best?.x ?? p.x) + 'px'
    target.style.top = (best?.y ?? p.y) + 'px'
    target.classList.toggle('valid', !!draft)
    ghost.style.left = clamp(p.x + 18, 4, w - 164) + 'px'
    ghost.style.top = clamp(p.y + 18, 4, h - 52) + 'px'
    ghost.classList.toggle('valid', !!draft)
    const copies = d.section?.node.copies ?? 1
    const name = d.section?.tail
      ? part.name + ' + ' + d.section.tail.length
      : copies > 1
        ? copies + '× ' + part.name
        : part.name
    required(ghost.querySelector('span')).textContent = remove
      ? 'Remove ' + name
      : draft
        ? required(best).label
        : park
          ? root
            ? 'Move vehicle'
            : 'Set aside · ' + name
          : name
  }
  function endDrag() {
    partDrag = null
    s.dragPart = null
    s.dragSource = null
    s.floating = null
    const target = $('#mount-target')
    if (target) {
      target.hidden = true
      required($('#part-ghost')).hidden = true
      $('#attachmentNodes')?.replaceChildren()
      paint()
      dirty()
    }
  }
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target instanceof Element)) return
    if (s.evaMenu && !e.target.closest('.evaMenu')) closeMenu()
    if (partDrag?.carried) {
      if (e.button === 0 && (e.target === canvas || e.target.closest('.library'))) {
        partDrag.carried = false
        partDrag.id = e.pointerId
        canvas.setPointerCapture(e.pointerId)
        return
      }
      endDrag()
      if (e.button !== 0) return
    }
    if (partDrag) return
    skipClick = false
    const btn = e.target.closest('button')
    if (btn?.dataset.do === 'jump' && e.button === 0 && !btn.disabled) return action('jump')
    const key = btn?.dataset.do && buttons[btn.dataset.do]
    if (btn && key) {
      btn.setPointerCapture(e.pointerId)
      hold(key, e.pointerId)
      return
    }
    const p = point(e)
    // A click can follow Undo before the next frame. Refresh the picking
    // geometry before starting a drag against a different assembly.
    if (s.view === 'build' && s.bay?.config !== s.config) draw(s, performance.now() / 1000)
    if (s.view === 'build' && e.button === 0 && (btn?.dataset.source || e.target === canvas)) {
      const loose = e.target === canvas && pickFigure(s.bay?.figures, p)
      if (loose) {
        canvas.setPointerCapture(e.pointerId)
        partDrag = {
          ...p,
          id: e.pointerId,
          part: partOf(loose.item.node),
          source: { loose: loose.item, part: loose.item.node, tail: loose.item.tail },
          dx: loose.x - p.x,
          dy: loose.y - p.y,
        }
        return
      }
      const hit = e.target === canvas ? pickPart(s, p, view) : null
      const source = btn?.dataset.source?.split('-')
      const i = source ? Number(source[0]) : hit?.node
      const j = source?.[1] != null ? Number(source[1]) : hit?.sideIndex
      const n = i != null ? spine(s.config)[i] : undefined
      if (n && i != null && s.bay) {
        const node = j == null ? n : n.sides[j]
        const engine = !!(hit?.branchEngine || source?.[2])
        const part = engine ? parts.engine[required(node.engine)] : partOf(node)
        ;(btn ?? canvas).setPointerCapture(e.pointerId)
        const origin = j == null ? stackSource(s.config, i) : { i, j, engine, part: node }
        partDrag = { ...p, part, source: origin, id: e.pointerId }
        if ((hit || i === 0) && j == null) {
          const { rows, height } = geometry(s.config)
          const mid = rows[i].top / 2
          const center = view?.project(0, mid, 0) ?? {
            x: s.bay.x,
            y: s.bay.y + (height / 2 - mid) * s.bay.unit,
          }
          partDrag.dx = center.x - p.x
          partDrag.dy = center.y - p.y
        }
        return
      }
    }
    if (btn?.dataset.part && !btn.disabled) {
      btn.setPointerCapture(e.pointerId)
      partDrag = { ...p, part: required(list.find((v) => v.id === btn.dataset.part)), id: e.pointerId }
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
    if (partDrag?.id === e.pointerId) {
      partDrag.touch = e.pointerType === 'touch'
      movePart(p, e.shiftKey)
      return
    }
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
  for (const name of ['pointerup', 'pointercancel'] as const)
    document.addEventListener(name, (e) => {
      release(e.pointerId)
      const old = pointers.get(e.pointerId)
      pointers.delete(e.pointerId)
      if (partDrag?.id === e.pointerId) {
        if (
          name === 'pointerup' &&
          e.pointerType === 'mouse' &&
          e.target === canvas &&
          !partDrag.moving &&
          partDrag.source
        ) {
          partDrag.carried = true
          movePart(point(e), e.shiftKey)
          return
        }
        if (partDrag.moving && name === 'pointerup') movePart(point(e), e.shiftKey)
        const { part, moving, hit, source } = partDrag
        endDrag()
        if (!moving && source && name === 'pointerup') action('category-' + part.slot)
        if (moving && name === 'pointerup') {
          skipClick = true
          if (hit) fit(part, hit)
          else if (!source) notify('No compatible attachment point')
        }
      } else if (name === 'pointerup' && old && !old.moved) {
        if (s.clean) return action('cinema')
        if (s.f?.eva && s.view === 'pad' && e.button === 0) return interact(pickEva(old.x, old.y), old)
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

import type { Host, WorkshopControls } from './controllers.ts'
import type { Point } from '../map/types.ts'
import type { Draft } from './profile.ts'
import { required } from '../required.ts'
import { clamp } from '../flight/orbital-math.ts'
import { canvas, view, draw, w, h } from '../render/scene.ts'
import { assembleAt, sockets, pickPart, pickFigure, snapAngle, type Socket } from '../vehicle/attachment.ts'
import {
  canPark,
  centeredFrame,
  editTop,
  lift,
  looseNode,
  stackSource,
  type DragSource,
  type Loose,
} from '../vehicle/loose.ts'
import { radial, axial, mountCopies, spine, partOf, geometry, surfaceHost } from '../vehicle/assembly.ts'
import { partById, parts, type Part } from '../vehicle/catalog.ts'
import type { Design } from '../vehicle/parts.ts'

interface Drag extends Point {
  id: number
  part: Part
  source?: DragSource
  dx?: number
  dy?: number
  touch?: boolean
  moving?: boolean
  placementChanged?: boolean
  carried?: boolean
  section?: Pick<Loose, 'node' | 'tail' | 'children'>
  grip?: ReturnType<NonNullable<typeof view>['grab']>
  fromCanvas?: boolean
  connector?: HTMLElement
  half?: number
  targets?: Socket[]
  pointer?: Point
  lifted?: Design
  remaining?: Loose[]
  hit?: (Partial<Draft> & { draft: Design }) | null
}

const $ = (q: string) => document.querySelector<HTMLElement>(q)

export function createPartDrag({
  s,
  paint,
  dirty,
  action,
  fit,
  notify,
}: Host<'s' | 'paint' | 'dirty' | 'action' | 'notify'> & Pick<WorkshopControls, 'fit'>) {
  let partDrag: Drag | null = null
  function begin(e: PointerEvent, btn: HTMLButtonElement | null, p: Point) {
    // A click can follow Undo before the next frame. Refresh the picking
    // geometry before starting a drag against a different assembly.
    if (s.view === 'build' && s.bay?.config !== s.config) draw(s, performance.now() / 1000)
    if (s.view === 'build' && e.button === 0 && (btn?.dataset.source || e.target === canvas)) {
      const loose = e.target === canvas && (view ? view.pickLoose(p) : pickFigure(s.bay?.figures, p))
      if (loose) {
        canvas.setPointerCapture(e.pointerId)
        partDrag = {
          ...p,
          id: e.pointerId,
          part: partOf(loose.item.node),
          source: {
            loose: loose.item,
            part: loose.item.node,
            tail: loose.item.tail,
            children: loose.item.children,
          },
          fromCanvas: true,
          dx: loose.x - p.x,
          dy: loose.y - p.y,
        }
        return true
      }
      const hit = e.target === canvas ? pickPart(s, p, view) : null
      const source = btn?.dataset.source?.split('-')
      // An inline joint belongs to the upper node for inspection. Grabbing it
      // still lifts the lower stack, just as grabbing the tank beneath it does.
      const grabbed = hit?.slot === 'separator' && hit.sideIndex == null ? hit.node + 1 : hit?.node
      const i = source ? Number(source[0]) : grabbed
      const j = source?.[1] != null ? Number(source[1]) : hit?.sideIndex
      const n = i != null ? spine(s.config)[i] : undefined
      if (n && i != null && s.bay) {
        const node = j == null ? n : n.sides[j]
        const engine = !!(hit?.branchEngine || source?.[2])
        const part = engine ? parts.engine[required(node.engine)] : partOf(node)
        ;(btn ?? canvas).setPointerCapture(e.pointerId)
        const origin: DragSource = j == null ? stackSource(s.config, i) : { i, j, engine, part: node }
        if (!engine && !node.sides && radial(node)) {
          const children = n.sides.filter((m) => m.onRadial)
          if (children.length) origin.children = children
        }
        partDrag = { ...p, part, source: origin, id: e.pointerId, fromCanvas: !!hit }
        if (!view && (hit || i === 0) && j == null) {
          const { rows, height } = geometry(s.config)
          const mid = rows[i].top / 2
          const center = {
            x: s.bay.x,
            y: s.bay.y + (height / 2 - mid) * s.bay.unit,
          }
          partDrag.dx = center.x - p.x
          partDrag.dy = center.y - p.y
        }
        return true
      }
    }
    if (btn?.dataset.part && !btn.disabled) {
      btn.setPointerCapture(e.pointerId)
      partDrag = { ...p, part: required(partById(btn.dataset.part)), id: e.pointerId }
      return true
    }
    return false
  }
  function movePart(p: Point, free: boolean) {
    if (!partDrag || !s.bay) return
    const d = partDrag,
      { part, source } = d
    if (!d.moving) {
      if (!d.carried && Math.hypot(p.x - d.x, p.y - d.y) < 6) return
      d.moving = true
      const copies = !source?.engine && source?.part.copies
      if (copies && (source?.part.slot !== 'chute' || copies > 1)) {
        s.symmetry = copies === 4 || copies === 2 ? copies : 1
      }
      delete s.partMenu
      d.targets = sockets(s, part, view, source)
      const node = looseNode(part, source, s.symmetry)
      d.section = node && {
        node,
        ...(source?.children && { children: source.children }),
        ...(source?.tail?.length ? { tail: source.tail } : {}),
      }
      if (view && d.section && canPark(part)) {
        d.grip = view.grab(d.section, s.config.paint, source, d.fromCanvas ? d : undefined)
      }
      if (!d.grip && node?.sides) {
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
      if (node?.sides && d.targets.some((t) => t.jointY != null)) {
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
    const { space, origin, unit } = s.bay
    const overBay =
      p.x >= space.left &&
      p.x <= space.left + space.width &&
      p.y >= space.top &&
      p.y <= space.top + space.height
    const held = d.grip?.move(p)
    const x = held?.center.x ?? p.x + (d.dx ?? 0)
    const y = held?.center.y ?? p.y + (d.dy ?? 0)
    const position = held?.position ?? { x: (x - origin.x) / unit, y: (origin.y - y) / unit, z: 0 }
    const root = source?.i === 0 && source.j == null
    const radius = d.touch ? 26 : 17
    const tip = held?.tip ?? { x, y: y + (part.slot === 'pod' ? 1 : -1) * (d.half ?? 0) }
    const surface =
      ['utility', 'boost', 'fins', 'chute'].includes(part.slot) || (part.slot === 'separator' && part.radial)
    if (overBay && !free) {
      for (const t of d.targets) {
        const axial = d.section?.node.sides && t.jointY != null
        const delta = Math.hypot(t.x - (axial ? tip.x : p.x), t.y - (axial ? tip.y : p.y))
        if (delta < dist && delta < (t.point.replace != null ? 32 : radius)) {
          dist = delta
          best = t
        }
      }
      if (surface) {
        const hit = pickPart(s, p, view)
        if (
          hit &&
          (part.slot === 'fins' || part.slot === 'utility') &&
          hit.sideIndex != null &&
          !hit.branchEngine &&
          (hit.slot === 'tank' || hit.slot === 'boost') &&
          hit.at != null
        ) {
          if (!best?.point.onRadial || best.point.host !== hit.node || dist > 7)
            best = {
              ...p,
              point: { host: hit.node, onRadial: true, angle: hit.angle, at: hit.at },
              label: hit.slot === 'tank' ? 'Side tank' : 'Booster',
            }
        } else if (!best && hit && surfaceHost(hit.slot, part) && hit.sideIndex == null) {
          best = {
            ...p,
            point: { host: hit.node, angle: hit.angle, at: hit.at },
            label: part.slot === 'chute' ? 'Pod mount' : part.slot === 'utility' ? 'Surface' : 'Radial mount',
          }
        }
      }
    }
    const remove = source && inside
    $('.removeDrop')?.classList.toggle('active', inside)
    const start = overBay && !free && axial(part.slot) && !spine(s.config).length
    let point = start ? { insert: 0 } : best?.point
    if (point?.angle != null) point = { ...point, angle: snapAngle(point.angle, s.angleSnap) }
    const moving = source && d.section?.node.copies ? { ...source, part: d.section.node } : source
    const draft = assembleAt(s.config, part, point, s.symmetry, moving)
    const host = point?.host
    const linked = s.mountPreview?.linked
    s.mountPreview = undefined
    if (
      draft &&
      host != null &&
      (source?.i == null || source.j != null) &&
      canPark(part) &&
      (part.slot !== 'chute' || part.radial)
    ) {
      const sides = draft.nodes[host].sides
      const branch =
        point?.branch ??
        (part.slot === 'tank' || part.slot === 'boost' ? sides.findIndex(radial) : sides.length - 1)
      const mount = sides[branch]
      if (mount) {
        const replace =
          point?.branch ??
          (mount.slot === 'boost' || mount.slot === 'fins'
            ? spine(s.config)[host].sides.findIndex(
                (m) => m.slot === mount.slot && !!m.onRadial === !!mount.onRadial,
              )
            : undefined)
        s.mountPreview = {
          draft,
          host,
          branch,
          mount,
          replace,
          linked: point?.onRadial || point?.branch != null ? mount.copies : undefined,
        }
      }
    }
    if (linked !== s.mountPreview?.linked) paint()
    d.grip?.preview(s.mountPreview)
    const park = overBay && !best && canPark(part)
    const frame = s.bayFrame ?? centeredFrame(s.config)
    d.hit = null
    // Dropping a lifted stack back on its original joint is a no-op.
    // Keep the existing design, undo history and framing intact.
    const returned = source?.i != null && source.j == null && best?.point.insert === source.i
    if (remove || (draft && !returned)) {
      d.hit = { draft: remove ? d.lifted : required(draft), loose: d.remaining }
      if (start && draft) {
        d.hit.bayFrame = {
          height: frame.height,
          top: position.y + geometry(draft).height / 2,
          x: position.x,
          z: position.z,
        }
      } else if (draft && (best?.point.insert === 0 || best?.point.replace === 0)) {
        d.hit.bayFrame = editTop(frame, d.lifted, draft)
      }
    } else if (park && root) {
      const delta = held?.delta ?? { x: (p.x - d.x) / s.bay.unit, y: (d.y - p.y) / s.bay.unit, z: 0 }
      d.hit = {
        draft: s.config,
        bayFrame: {
          height: frame.height,
          top: frame.top + delta.y,
          x: frame.x + delta.x,
          z: frame.z + delta.z,
        },
      }
    } else if (park && d.section) {
      const item = {
        ...d.section,
        position,
        x: clamp((x - space.left) / space.width, 0, 1),
        y: clamp((y - space.top) / space.height, 0, 1),
      }
      d.hit = { draft: d.lifted, loose: [...d.remaining, item] }
    }
    if (draft && d.section?.node.sides && best?.jointY != null) d.grip?.snap(best.jointY)
    s.floating = !s.mountPreview && !d.grip && canPark(part) && d.section ? { ...d.section, x, y } : null
    if (d.connector) {
      d.connector.style.left = tip.x + 'px'
      d.connector.style.top = tip.y + 'px'
      d.connector.hidden = !!draft || free
    }
    dirty()
    for (const t of d.targets) {
      if (!t.dot) continue
      t.dot.hidden = free
      const sameGroup =
        best &&
        best.point.host === t.point.host &&
        (best.point.branch != null
          ? best.point.branch === t.point.branch
          : best.point.onRadial && t.point.onRadial)
      if (t.follow) {
        const pos = sameGroup && s.mountPreview ? t.follow(s.mountPreview.mount) : t
        t.dot.style.left = pos.x + 'px'
        t.dot.style.top = pos.y + 'px'
      }
      t.dot.classList.toggle('snap', !!draft && (t === best || !!sameGroup))
    }
    target.hidden = !best || !draft
    ghost.hidden = false
    target.style.left = (best?.x ?? p.x) + 'px'
    target.style.top = (best?.y ?? p.y) + 'px'
    target.classList.toggle('valid', !!draft)
    ghost.style.left = clamp(p.x + 18, 4, w - 164) + 'px'
    ghost.style.top = clamp(p.y + 18, 4, h - 52) + 'px'
    ghost.classList.toggle('valid', !!draft)
    const copies = s.mountPreview?.mount.copies ?? d.section?.node.copies ?? 1
    const name = d.section?.tail
      ? part.name + ' + ' + d.section.tail.length
      : copies > 1
        ? copies + '× ' + part.name
        : part.name
    required(ghost.querySelector('span')).textContent = remove
      ? 'Remove ' + name
      : draft
        ? start
          ? 'Start stack'
          : (copies > 1 ? copies + '× ' : '') + required(best).label
        : park
          ? root
            ? 'Move vehicle'
            : 'Set aside · ' + name
          : name
  }
  function endDrag() {
    partDrag?.grip?.release()
    partDrag = null
    s.dragPart = null
    s.dragSource = null
    s.floating = null
    s.mountPreview = undefined
    const target = $('#mount-target')
    if (target) {
      target.hidden = true
      required($('#part-ghost')).hidden = true
      $('#attachmentNodes')?.replaceChildren()
      paint()
      dirty()
    }
  }

  function resume(e: PointerEvent, target: Element) {
    if (!partDrag?.carried) return true
    if (e.button !== 0 || (target !== canvas && !target.closest('.library'))) {
      endDrag()
      return e.button !== 0
    }
    partDrag.carried = false
    partDrag.id = e.pointerId
    canvas.setPointerCapture(e.pointerId)
    return true
  }

  // A mouse click can pick up a stack for a second click to drop it.
  // Only a completed drag consumes the browser's subsequent click.
  function finish(e: PointerEvent, p: Point) {
    const d = required(partDrag)
    if (e.type === 'pointercancel') {
      endDrag()
      return false
    }
    if (s.partMenu && !d.moving && e.target === canvas) {
      endDrag()
      return false
    }
    if (e.pointerType === 'mouse' && e.target === canvas && !d.moving && d.source) {
      d.carried = true
      movePart(p, e.shiftKey)
      return false
    }
    if (d.moving) movePart(p, e.shiftKey)
    const changedMount = d.placementChanged && s.mountPreview
    endDrag()
    if (!d.moving) {
      if (d.source) action('category-' + d.part.slot)
      return false
    }
    if (d.fromCanvas && !changedMount && !e.shiftKey && Math.hypot(p.x - d.x, p.y - d.y) < 6) return true
    if (d.hit) fit(d.part, d.hit)
    else if (!d.source) notify('No compatible attachment point')
    return true
  }

  return {
    get active() {
      return partDrag !== null
    },
    get pointerId() {
      return partDrag?.id
    },
    begin,
    resume,
    finish,
    cancel: endDrag,
    remove() {
      const d = partDrag
      if (!d?.source || !d.lifted || !d.remaining) return false
      endDrag()
      fit(d.part, { draft: d.lifted, loose: d.remaining })
      return true
    },
    move(e: PointerEvent, p: Point) {
      required(partDrag).touch = e.pointerType === 'touch'
      movePart(p, e.shiftKey)
    },
    refresh(free: boolean, resize = false) {
      const d = partDrag
      if (!d?.moving) return
      const node = d.source?.part ?? d.section?.node
      if (
        resize &&
        !d.source?.engine &&
        node?.copies &&
        !node.sides &&
        (node.slot !== 'chute' || parts.chute[node.index].radial)
      ) {
        const copies = mountCopies(node.slot, s.symmetry)
        const resized = { ...node, copies }
        if (node.fills)
          resized.fills = Array.from({ length: copies }, (_, k) => node.fills?.[k % node.copies] ?? 100)
        d.section = { ...d.section, node: resized }
        d.placementChanged = true
      }
      movePart(required(d.pointer), free)
    },
    lostCapture(id: number) {
      if (partDrag?.id === id && !partDrag.carried) endDrag()
    },
  }
}

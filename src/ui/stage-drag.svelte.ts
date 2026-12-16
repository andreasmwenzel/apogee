import { onDestroy } from 'svelte'
import type { MoveStage } from '../app/controllers.ts'
import type { StageAction } from '../vehicle/staging.ts'
import { rearrange, sequenceKey } from '../vehicle/staging.ts'

// A stage receives actions across its entire face. A grip is also a
// reorder target for another grip. The + buttons address exact gaps.
function destination(root: HTMLElement, x: number, y: number, from: number, individual: boolean) {
  const hit = document.elementFromPoint(x, y)
  if (!hit || !root.contains(hit)) return
  const gap = hit.closest<HTMLElement>('[data-insert]')
  if (gap) return { row: gap, cue: 'insert', to: Number(gap.dataset.insert), join: false }
  const row = hit.closest<HTMLElement>('[data-stage]')
  if (!row) return
  const i = Number(row.dataset.stage)
  if (i === from) {
    if (!individual) return
    const rect = row.getBoundingClientRect()
    if (y > rect.top + 6 && y < rect.bottom - 6) return
    const above = y <= rect.top + 6
    return { row, cue: above ? 'above' : 'below', to: i + Number(above), join: false }
  }
  if (!individual && !row.hasAttribute('data-empty') && hit.closest<HTMLElement>('.stageNumber')) {
    const above = i > from
    return { row, cue: above ? 'above' : 'below', to: i + Number(above), join: false }
  }
  return { row, cue: 'join', to: i, join: true }
}

function dragImage(source: HTMLElement, root: HTMLElement) {
  const rect = source.getBoundingClientRect()
  const ghost = source.cloneNode(true)
  if (!(ghost instanceof HTMLElement)) throw Error('Invalid drag image')
  ghost.classList.add('stageGhost')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  ghost.querySelectorAll('.stageGap, .stageDetail').forEach((el) => el.remove())
  for (const el of [ghost, ...ghost.querySelectorAll('[data-move], [data-do]')]) {
    for (const name of ['data-stage', 'data-move', 'data-do', 'data-next']) el.removeAttribute(name)
  }
  ghost.style.width = rect.width + 'px'
  ;(root.closest('dialog') ?? document.body).append(ghost)
  return ghost
}

// Capture only after the drag threshold so taps can still open the details.
// A held pointer must survive HUD repaints but not a change of sequence.
export function useStageDrag(read: () => StageAction[][], isPreflight: () => boolean, moveStage: MoveStage) {
  let active: { sequence: string; preflight: boolean; cancel: () => void } | null = null
  const key = $derived(sequenceKey(read()))
  const preflight = $derived(isPreflight())
  $effect(() => {
    const sequence = key
    const editing = preflight
    if (active && (active.sequence !== sequence || active.preflight !== editing)) active.cancel()
  })
  onDestroy(() => active?.cancel())
  return function grab(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    const sequence = read()
    if (!(e.target instanceof Element)) return
    if (e.button !== 0 || !e.isPrimary || active || e.target.closest('[data-do], select')) return
    const handle = e.target.closest<HTMLElement>('[data-move]')
    if (!handle) return
    const row = handle.closest<HTMLElement>('[data-stage]')
    if (!row) return
    const root = e.currentTarget,
      from = Number(row.dataset.stage)
    const id = handle.dataset.move || undefined
    const drag = { from, id, sequence: key }
    const source = id ? handle : row
    const rect = source.getBoundingClientRect()
    const dx = e.clientX - rect.left
    const dy = e.clientY - rect.top
    const controller = new AbortController()
    const { signal } = controller
    const scroller = root.closest('dialog') ?? root
    let x = e.clientX,
      y = e.clientY,
      ghost: HTMLElement | undefined,
      target: ReturnType<typeof destination> | null,
      frame: number | undefined
    function update() {
      if (target) delete target.row.dataset.cue
      target = destination(root, x, y, from, !!id)
      if (target) {
        const { row, cue, to, join } = target
        if (rearrange(sequence, { ...drag, to, join }, preflight)) row.dataset.cue = cue
        else target = null
      }
      const left = Math.max(2, Math.min(innerWidth - rect.width - 2, x - dx - 18))
      const top = Math.max(2, y - dy - 22)
      // The editor scrolls inside a modal in the browser's top layer.
      const bounds = scroller === root ? null : scroller.getBoundingClientRect()
      const offsetX = bounds ? bounds.left + scroller.clientLeft : 0
      const offsetY = bounds ? bounds.top + scroller.clientTop - scroller.scrollTop : 0
      if (ghost) ghost.style.transform = 'translate3d(' + (left - offsetX) + 'px,' + (top - offsetY) + 'px,0)'
    }
    function scroll() {
      const rect = scroller.getBoundingClientRect()
      const dy = y < rect.top + 26 ? -6 : y > rect.bottom - 26 ? 6 : 0
      const before = scroller.scrollTop
      if (dy && x >= rect.left - 16 && x <= rect.right + 16 && y >= rect.top - 18 && y <= rect.bottom + 18)
        scroller.scrollTop += dy
      if (before !== scroller.scrollTop) update()
      frame = requestAnimationFrame(scroll)
    }
    function finish() {
      controller.abort()
      if (frame != null) cancelAnimationFrame(frame)
      ghost?.remove()
      if (target) delete target.row.dataset.cue
      delete source.dataset.dragging
      for (const row of root.querySelectorAll<HTMLElement>('[data-accept]')) delete row.dataset.accept
      active = null
    }
    active = { sequence: key, preflight, cancel: finish }
    window.addEventListener(
      'pointermove',
      (p) => {
        if (p.pointerId !== e.pointerId) return
        x = p.clientX
        y = p.clientY
        if (!ghost) {
          if (Math.hypot(x - e.clientX, y - e.clientY) < 5) return
          root.setPointerCapture(p.pointerId)
          ghost = dragImage(source, root)
          source.dataset.dragging = ''
          for (const row of root.querySelectorAll<HTMLElement>('[data-stage]')) {
            const to = Number(row.dataset.stage)
            if (rearrange(sequence, { ...drag, to, join: true }, preflight)) row.dataset.accept = ''
          }
          frame = requestAnimationFrame(scroll)
        }
        update()
      },
      { signal },
    )
    window.addEventListener(
      'pointerup',
      (p) => {
        if (p.pointerId !== e.pointerId) return
        if (ghost) {
          x = p.clientX
          y = p.clientY
          update()
        }
        finish()
        if (target) moveStage({ ...drag, to: target.to, join: target.join })
      },
      { signal },
    )
    window.addEventListener(
      'pointercancel',
      (p) => {
        if (p.pointerId === e.pointerId) finish()
      },
      { signal },
    )
    window.addEventListener('blur', finish, { signal })
    window.addEventListener(
      'keydown',
      (k) => {
        if (k.key !== 'Escape' && k.key !== ' ') return
        k.preventDefault()
        k.stopPropagation()
        if (k.key === 'Escape') finish()
      },
      { signal, capture: true },
    )
  }
}

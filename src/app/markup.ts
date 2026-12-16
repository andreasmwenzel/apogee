import type { Component } from 'svelte'
import { required } from '../required.ts'
import { surface } from '../ui/surface.svelte.ts'
import Title from '../ui/dialogs/Title.svelte'

export const $ = <T extends HTMLElement = HTMLElement>(q: string) => required(document.querySelector<T>(q), q)
export const modal = $<HTMLDialogElement>('dialog')
const heading = surface(Title)
let dispose: (() => void) | undefined

function dismiss() {
  heading.clear()
  dispose?.()
  dispose = undefined
  modal.replaceChildren()
}
modal.addEventListener('close', () => {
  if (!modal.open) dismiss()
})

// Native dialog owns focus, Escape and the top layer. Repainting the same
// editor preserves scroll position, draft inputs and pointer capture.
export function dialog<Props extends Record<string, unknown>>(screen: Component<Props>, kind = '', id = '') {
  const view = surface(screen)
  let target: HTMLElement = modal
  return (title: string, props: Props) => {
    if (!modal.open || dispose !== view.clear) {
      dismiss()
      dispose = view.clear
      if (title) heading.paint(modal, { title })
      if (id) {
        target = document.createElement('div')
        target.id = id
        modal.append(target)
      }
    } else if (title) heading.paint(modal, { title })
    modal.dataset.kind = kind
    view.paint(target, props)
    if (!modal.open) modal.showModal()
  }
}

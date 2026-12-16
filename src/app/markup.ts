import type { Component } from 'svelte'
import { required } from '../required.ts'
import { surface } from '../ui/surface.svelte.ts'
import Dialog from '../ui/dialogs/Dialog.svelte'

export const $ = <T extends HTMLElement = HTMLElement>(q: string) => required(document.querySelector<T>(q), q)
export const modal = $<HTMLDialogElement>('dialog')
let dispose: (() => void) | undefined

modal.addEventListener('close', () => {
  // A new dialog can open before the previous close event arrives.
  if (modal.open) return
  dispose?.()
  dispose = undefined
})

// The native dialog handles focus and Escape. Keep the same Svelte editor
// mounted during updates so drafts, scroll position and pointer capture survive.
export function dialog<Props extends Record<string, unknown>>(screen: Component<Props>, kind = '', id = '') {
  const view = surface<{ title: string; id: string; screen: Component<Props>; props: Props }>(Dialog)
  return (title: string, props: Props) => {
    if (!modal.open || dispose !== view.clear) dispose?.()
    dispose = view.clear
    modal.dataset.kind = kind
    view.paint(modal, { title, id, screen, props })
    if (!modal.open) modal.showModal()
  }
}

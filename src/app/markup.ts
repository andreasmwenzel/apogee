import { required } from '../required.ts'
import type { IconNode } from 'lucide'
import { X } from 'lucide'

const $ = <T extends HTMLElement = HTMLElement>(q: string) => required(document.querySelector<T>(q), q)
const modal = $<HTMLDialogElement>('dialog')
const icon = (i: IconNode, n = 20) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([a, v]) => a + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')}</svg>`
const button = (action: string, label: string, content: string, cls = '', disabled = false) =>
  `<button type="button" data-do="${action}" aria-label="${label}" title="${label}" class="${cls}" ${disabled ? 'disabled' : ''}>${content}</button>`
const ui = (a: string, i: IconNode, l: string, c = '') => button(a, l, icon(i), c)
const escapeText = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const row = (i: IconNode, label: string, value: string | number, unit = '') =>
  `<div class="row">${icon(i, 17)}${label}<b>${value} <small>${unit}</small></b></div>`
function dialog(title: string, html: string, kind = '') {
  modal.dataset.kind = kind
  modal.innerHTML = '<div class="title"><h2>' + title + '</h2>' + ui('close', X, 'Close') + '</div>' + html
  modal.showModal()
}
export { $, modal, button, icon, row, escapeText, ui, dialog }

import { X } from 'lucide'

const $ = (q) => document.querySelector(q)
const modal = $('dialog')
const icon = (i, n = 20) =>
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
const button = (action, label, content, cls = '', disabled = false) =>
  `<button type="button" data-do="${action}" aria-label="${label}" title="${label}" class="${cls}" ${disabled ? 'disabled' : ''}>${content}</button>`
const ui = (a, i, l, c = '') => button(a, l, icon(i), c)
const escapeText = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const row = (i, label, value, unit = '') =>
  `<div class="row">${icon(i, 17)}${label}<b>${value} <small>${unit}</small></b></div>`
function dialog(title, html, kind = '') {
  modal.dataset.kind = kind
  modal.innerHTML = '<div class="title"><h2>' + title + '</h2>' + ui('close', X, 'Close') + '</div>' + html
  modal.showModal()
}
export { $, modal, button, icon, row, escapeText, ui, dialog }

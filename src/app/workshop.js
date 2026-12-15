import { spine, place, quickPoint, drop } from '../vehicle/assembly.js'
import { flightModes } from '../flight/coach.js'
import { render as mount, h as element } from 'preact'
import { FlightPlan } from '../ui/plan.jsx'
import { rehearse } from '../vehicle/rehearsal.js'
import { tier, unlocked } from '../progress/program.js'
import { design, available, emptyDesign, complete } from '../vehicle/parts.js'
import { $, modal, dialog, escapeText } from './markup.js'

export function createWorkshop({ s, runtime, save, action, render, notify, resetCamera }) {
  const partList = available()
  const snapshot = () => ({ config: s.config, loose: s.loose, bayFrame: s.bayFrame })
  function edit(config, loose = s.loose, bayFrame = s.bayFrame) {
    s.past.push(snapshot())
    if (s.past.length > 50) s.past.shift()
    s.future = []
    s.config = config
    s.loose = loose
    s.bayFrame = bayFrame
    save()
  }
  function fit(part, point) {
    if (typeof part === 'string') part = partList.find((p) => p.id === part)
    if (!part) return
    if (s.view !== 'build') return
    if (part.tier > tier(s)) return notify('Research tier ' + part.tier + ' in Mission control.')
    const config =
      point?.draft ?? place(s.config, part, point ?? quickPoint(s.config, part, s.camera.azimuth), s.symmetry)
    if (!config) return notify('No compatible attachment point')
    edit(config, point?.loose, point?.bayFrame)
    runtime.sound?.tone(420, 0.09)
    render()
  }
  function showPlan() {
    if (modal.dataset.kind !== 'plan' || !modal.open)
      dialog('Flight plan', '<div id="flightPlan"></div>', 'plan')
    mount(element(FlightPlan, { s }), $('#flightPlan'))
  }
  function planAction(a) {
    if (!complete(s.config) && !['flightPlan', 'toWorkshop'].includes(a) && !a.startsWith('recall-')) return
    if (a === 'flightPlan') s.trial = null
    else if (a === 'rehearse')
      s.trial = rehearse(s.bodies, s.site, s.config, s.career && s.lab.level < 3 && s.site === 2)
    else if (a === 'storeDesign') {
      const id = s.blueprints.length + 1
      s.blueprints.unshift({ name: s.name + ' #' + id, config: s.config, pilot: s.pilot })
    } else if (a.startsWith('recall-')) {
      const v = s.blueprints[Number(a.slice(7))]
      if (!unlocked(v.config, tier(s))) return alertDesign()
      edit(design(v.config), s.loose, null)
      s.name = v.name.replace(/ #\d+$/, '')
      s.pilot = Object.hasOwn(flightModes, v.pilot) ? v.pilot : 'manual'
      s.trial = null
    } else if (a === 'toWorkshop' || a === 'acceptPlan') {
      modal.close()
      document.activeElement.blur()
      return action(a === 'toWorkshop' ? 'build' : 'pad')
    } else {
      const [name, value] = a.split('-'),
        n = Number(value)
      if (name === 'pilot' && Object.hasOwn(flightModes, value)) s.pilot = value
      else {
        const key = { height: 'target', ignite: 'airStart', fill: 'fill' }[name]
        if (!key) return
        edit(design({ ...s.config, [key]: key === 'airStart' ? !!n : n }))
        s.trial = null
      }
    }
    save()
    render()
    showPlan()
  }
  function alertDesign() {
    s.trial = { warning: 'This design needs parts you have not researched.', samples: [] }
    showPlan()
  }
  function editAssembly(a) {
    if (a.startsWith('category-')) {
      s.category = a.slice(9)
      s.search = ''
    }

    if (a === 'symmetry') s.symmetry = s.symmetry === 1 ? 2 : s.symmetry === 2 ? 4 : 1
    if (a.startsWith('discard-')) {
      const [, i, j, e] = a.split('-')
      edit(drop(s.config, +i, j == null ? null : +j, !!e))
    }
    if (a.startsWith('remove-') || a === 'removeLast') {
      const entries = spine(s.config)
        .flatMap((n, i) => n.sides.map((m, j) => ({ m, i, j })))
        .filter((x) => x.m.slot === 'utility')
      const target = a === 'removeLast' ? entries.at(-1) : entries[Number(a.slice(7))]
      if (target) edit(drop(s.config, target.i, target.j))
    }
    if (a.startsWith('paint-')) edit({ ...s.config, paint: Number(a.slice(6)) })
    if (a === 'defaults') {
      edit(emptyDesign(), [], null)
      s.search = ''
      s.category = 'pod'
      resetCamera()
    }
    if (a.startsWith('detach-')) {
      const slot = a.slice(7)
      edit(
        drop(
          s.config,
          spine(s.config).findLastIndex((n) => n.slot === slot),
        ),
      )
    }
    if (a === 'undo' || a === 'redo') {
      const [from, to] = a === 'undo' ? [s.past, s.future] : [s.future, s.past]
      if (!from.length) return
      to.push(snapshot())
      Object.assign(s, from.pop())
      save()
    }
  }

  function rename() {
    dialog(
      'Rename vehicle',
      '<form><input aria-label="Vehicle name" required maxlength="22" value="' +
        escapeText(s.name) +
        '"><button class="primary wide">Save name</button></form>',
    )
    $('form input').select()
    $('form').onsubmit = (e) => {
      e.preventDefault()
      s.name = $('form input').value.trim() || s.name
      save()
      modal.close()
      render()
    }
    return
  }
  return { planAction, fit, editAssembly, rename }
}

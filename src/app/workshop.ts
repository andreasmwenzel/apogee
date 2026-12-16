import type { Host, Navigation } from './controllers.ts'
import type { Design, Part } from '../vehicle/parts.ts'
import { isSlot } from '../vehicle/parts.ts'
import type { StageMove } from '../vehicle/staging.ts'
import type { Point } from '../vehicle/assembly.ts'
import type { Draft } from './profile.ts'
import { Staging } from '../ui/staging.tsx'
import { editStaging } from '../vehicle/staging.ts'
import { parts } from '../vehicle/catalog.ts'
import { removeSeparator, spine, place, quickPoint, drop } from '../vehicle/assembly.ts'
import { flightModes } from '../flight/coach.ts'
import { render as mount, h as element } from 'preact'
import { FlightPlan } from '../ui/plan.tsx'
import { rehearse } from '../vehicle/rehearsal.ts'
import { tier, unlocked } from '../progress/program.ts'
import { design, available, emptyDesign, complete } from '../vehicle/parts.ts'
import { $, modal, dialog, escapeText } from './markup.ts'

export function createWorkshop({
  s,
  send,
  runtime,
  save,
  action,
  render,
  notify,
  resetCamera,
}: Host<'s' | 'send' | 'runtime' | 'save' | 'action' | 'render' | 'notify'> &
  Pick<Navigation, 'resetCamera'>) {
  const partList = available()
  const snapshot = () => ({ config: s.config, loose: s.loose, bayFrame: s.bayFrame })
  function edit(config: Design, loose = s.loose, bayFrame = s.bayFrame) {
    s.past.push(snapshot())
    if (s.past.length > 50) s.past.shift()
    s.future = []
    s.config = config
    s.loose = loose
    s.bayFrame = bayFrame
    save()
  }
  function fit(
    part: Part | string | undefined,
    point?: Point & { draft?: Design; loose?: Draft['loose']; bayFrame?: Draft['bayFrame'] },
  ) {
    if (typeof part === 'string') part = partList.find((p) => p.id === part)
    if (!part) return
    if (s.view !== 'build') return
    if (part.tier > tier(s)) return notify('Research tier ' + part.tier + ' in Mission control.')
    const config =
      point?.draft ?? place(s.config, part, point ?? quickPoint(s.config, part, s.camera.azimuth), s.symmetry)
    if (!config)
      return notify(
        part.slot === 'chute'
          ? 'Each command pod takes one main, one drogue and one radial set.'
          : part.slot === 'separator'
            ? part.radial
              ? 'Add boosters or side tanks first.'
              : 'Fit a pod or stack another powered stage first.'
            : 'No compatible attachment point',
      )
    edit(config, point?.loose, point?.bayFrame)
    runtime.sound?.tone(420, 0.09)
    render()
  }
  function moveStage(value: StageMove) {
    if (s.count) return
    if (s.f) {
      if (!send('staging', value)) return
    } else {
      if (!complete(s.config)) return
      const config = editStaging(s.config, value)
      if (config === s.config) return
      edit(config)
      s.trial = null
    }
    render()
    if (modal.open && modal.dataset.kind === 'staging')
      mount(element(Staging, { s, moveStage }), $('#stageEditor'))
  }
  function stagingAction(a: string) {
    const [op, key, side] = a.split('-')
    if (op === 'earlier' || op === 'later') {
      const value = { index: key.startsWith('chute') ? key : +key, direction: op === 'earlier' ? -1 : 1 }
      return moveStage(value)
    } else if (!s.f && op === 'stagePack') {
      const index = Number(key ?? 0)
      const host = spine(s.config).findIndex((n) => n.slot === 'pod')
      const branch = spine(s.config)[host].sides.findIndex((m) => m.index === index)
      if (branch >= 0) edit(drop(s.config, host, branch))
      else fit(parts.chute[index])
    } else if (!s.f && op === 'joint') {
      const host = +key,
        branch = side == null ? undefined : +side
      const n = spine(s.config)[host]
      const target = branch == null ? n : n.sides[branch]
      if (target.separator != null) edit(removeSeparator(s.config, host, branch))
      else fit(parts.separator[branch == null ? 0 : 1], { host, branch })
    }
    render()
    if (!modal.open) dialog('Staging', '<div id="stageEditor"></div>', 'staging')
    mount(element(Staging, { s, moveStage }), $('#stageEditor'))
  }
  function showPlan() {
    if (modal.dataset.kind !== 'plan' || !modal.open)
      dialog('Flight plan', '<div id="flightPlan"></div>', 'plan')
    mount(element(FlightPlan, { s }), $('#flightPlan'))
  }
  function planAction(a: string) {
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
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      return action(a === 'toWorkshop' ? 'build' : 'pad')
    } else {
      const [name, value] = a.split('-'),
        n = Number(value)
      if (name === 'pilot' && Object.hasOwn(flightModes, value)) s.pilot = value
      else {
        const options: Record<string, string> = { height: 'target', ignite: 'airStart', fill: 'fill' }
        const key = options[name]
        if (!key) return
        if (key === 'airStart') {
          const config = design({ ...s.config, airStart: !!n, earlyCore: false })
          const core = spine(config).findLast((n) => n.slot === 'engine')
          if (core) delete core.split
          delete config.stageOrder
          edit(config)
        } else edit(design({ ...s.config, [key]: n }))
        s.trial = null
      }
    }
    save()
    render()
    showPlan()
  }
  function alertDesign() {
    s.trial = { warning: 'This design needs parts you have not researched.' }
    showPlan()
  }
  function editAssembly(a: string) {
    if (a === 'addPack') return fit(parts.chute[0])
    if (a.startsWith('unfit-')) {
      const [, i, j] = a.split('-')
      edit(removeSeparator(s.config, +i, j == null ? undefined : +j))
    }
    if (a.startsWith('category-')) {
      const category = a.slice(9)
      if (!isSlot(category)) return
      s.category = category
      s.search = ''
    }

    if (a === 'symmetry') s.symmetry = s.symmetry === 1 ? 2 : s.symmetry === 2 ? 4 : 1
    if (a.startsWith('discard-')) {
      const [, i, j, e] = a.split('-')
      edit(drop(s.config, +i, j == null ? undefined : +j, !!e))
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
    $<HTMLInputElement>('form input').select()
    $('form').onsubmit = (e) => {
      e.preventDefault()
      s.name = $<HTMLInputElement>('form input').value.trim() || s.name
      save()
      modal.close()
      render()
    }
    return
  }
  return { moveStage, stagingAction, planAction, fit, editAssembly, rename }
}

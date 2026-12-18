import { mainTanks, setTankFill } from '../vehicle/inspection.ts'
import type { Host, Navigation } from './controllers.ts'
import type { Design, Part } from '../vehicle/parts.ts'
import { isSlot } from '../vehicle/parts.ts'
import type { StageMove } from '../vehicle/staging.ts'
import { centeredFrame, editTop } from '../vehicle/loose.ts'
import type { Point } from '../vehicle/assembly.ts'
import type { Draft } from './profile.ts'
import Staging from '../ui/staging/Staging.svelte'
import { editStaging } from '../vehicle/staging.ts'
import { parts, partById, paints, paintTier } from '../vehicle/catalog.ts'
import {
  exceedsReach,
  fuelPump,
  geometry,
  removeSeparator,
  spine,
  place,
  quickPoint,
  drop,
} from '../vehicle/assembly.ts'
import { displayState } from '../ui/surface.svelte.ts'
import FlightPlan from '../ui/plan/FlightPlan.svelte'
import { rehearse } from '../vehicle/rehearsal.ts'
import { tier, unlocked } from '../progress/program.ts'
import { connect, matchingPipes, restorePipes, tankPorts } from '../vehicle/plumbing.ts'
import { design, emptyDesign, complete } from '../vehicle/parts.ts'
import Rename from '../ui/dialogs/Rename.svelte'
import { modal, dialog } from './markup.ts'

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
  const snapshot = () => ({ config: s.config, loose: s.loose, bayFrame: s.bayFrame })
  const currentFrame = () => s.bayFrame ?? centeredFrame(s.config)
  function edit(config: Design, loose = s.loose, bayFrame: Draft['bayFrame'] = currentFrame()) {
    // A recovery pack extends the nose. Keep the capsule base and every
    // lower joint fixed for click, drag, removal and undo.
    if (
      bayFrame &&
      (!s.bayFrame || bayFrame === s.bayFrame) &&
      config.pod != null &&
      config.pod === s.config.pod
    ) {
      const change = geometry(config).rows[0]?.size - geometry(s.config).rows[0]?.size
      if (change) bayFrame = { ...bayFrame, top: bayFrame.top + change }
    }
    s.past.push(snapshot())
    if (s.past.length > 50) s.past.shift()
    s.future = []
    if (config.pipes) {
      const pipes = restorePipes(spine(config), config.pipes)
      if (pipes.length < config.pipes.length) notify('Disconnected pumps removed. Undo to restore them.')
      config = { ...config, pipes }
      if (!pipes.length) delete config.pipes
    }
    s.config = config
    s.loose = loose
    s.bayFrame = bayFrame && !spine(config).length ? { ...bayFrame, x: 0, z: 0 } : bayFrame
    save()
  }
  function fit(
    part: Part | string | undefined,
    point?: Point & { draft?: Design; loose?: Draft['loose']; bayFrame?: Draft['bayFrame'] },
  ) {
    if (typeof part === 'string') part = partById(part)
    if (!part) return
    if (s.view !== 'build') return
    if (part.tier > tier(s)) return notify('Research tier ' + part.tier + ' in Mission control.')
    const target = point ?? quickPoint(s.config, part, s.camera.azimuth)
    const config = point?.draft ?? place(s.config, part, target, s.symmetry)
    if (!config)
      return notify(
        part.slot === 'chute'
          ? 'Each command pod takes one main, one drogue and one radial set.'
          : part.slot === 'separator'
            ? part.radial
              ? 'Fit a radial separator to a tank on the lowest stage.'
              : 'Fit a pod or stack another powered stage first.'
            : 'No compatible attachment point',
      )
    if (exceedsReach(s.config, config))
      return notify('Pump exceeds ' + fuelPump.reach + ' m. Move the tanks closer or remove the pump.')
    let frame = point?.bayFrame
    if (!point?.draft && target && (target.insert === 0 || target.replace === 0)) {
      if (spine(s.config).length) frame = editTop(currentFrame(), s.config, config)
      else {
        // A catalog click has no drop point. Leave room to build toward the other end.
        const bay = currentFrame()
        const height = geometry(config).height
        const top =
          part.slot === 'pod' ? bay.height / 2 : part.slot === 'engine' ? height - bay.height / 2 : height / 2
        frame = { ...bay, top }
      }
    }
    edit(config, point?.loose, frame)
    runtime.sound?.tone(420, 0.09)
    render()
  }
  function moveStage(value: StageMove) {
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
      showStaging('Staging', { s: displayState(s), moveStage })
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
    showStaging('Staging', { s: displayState(s), moveStage })
  }
  function showPlan() {
    showPlanView('Flight plan', {
      s: displayState(s),
      importDesign(name: string, config: Design) {
        if (!unlocked(config, tier(s)) || paintTier(config.paint, s.system?.primaryColor) > tier(s))
          return 'Research the parts and paint in this design first.'
        s.blueprints.unshift({ name, config })
        save()
        showPlan()
        return ''
      },
    })
  }
  function planAction(a: string) {
    if (!complete(s.config) && !['flightPlan', 'toWorkshop'].includes(a) && !a.startsWith('recall-')) return
    if (a === 'flightPlan') s.trial = null
    else if (a === 'rehearse') s.trial = rehearse(s.bodies, s.site, s.config)
    else if (a === 'storeDesign') {
      const id = s.blueprints.length + 1
      s.blueprints.unshift({ name: s.name + ' #' + id, config: s.config })
    } else if (a.startsWith('recall-')) {
      const v = s.blueprints[Number(a.slice(7))]
      if (!unlocked(v.config, tier(s))) return alertDesign()
      edit(design(v.config), s.loose, null)
      s.name = v.name.replace(/ #\d+$/, '')
      s.trial = null
    } else if (a === 'toWorkshop' || a === 'acceptPlan') {
      modal.close()
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      return action(a === 'toWorkshop' ? 'build' : 'pad')
    } else {
      const [name, value] = a.split('-'),
        n = Number(value)
      if (name === 'ignite') {
        const config = design({ ...s.config, airStart: !!n, earlyCore: false })
        const core = spine(config).findLast((n) => n.slot === 'engine')
        if (core) delete core.split
        delete config.stageOrder
        edit(config)
      } else if (name === 'fill') {
        const config = design({ ...s.config, fill: n })
        for (const tank of mainTanks(config)) delete tank.fills
        edit(config)
      } else return
      s.trial = null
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
    if (a.startsWith('tankFill-') && s.partMenu) {
      const [, value, scope] = a.split('-')
      const next = setTankFill(s.config, s.partMenu.key, Number(value), scope === 'all')
      if (next) {
        edit(next)
        s.trial = null
      }
      return
    }
    if (a.startsWith('pipe-')) {
      const draft = s.config
      const [, mode, i, j, scope] = a.split('-')
      if (mode === 'connect') {
        const config = connect(draft, spine(draft), +i, +j, scope === 'all')
        if (!config) return notify('Those tanks are already connected.')
        if (exceedsReach(draft, config)) return notify('Pump exceeds ' + fuelPump.reach + ' m.')
        edit(config)
      } else {
        const config = structuredClone(draft)
        const pipes = config.pipes
        if (!pipes?.[+i]) return
        const selected = j === 'all' ? matchingPipes(tankPorts(spine(config)), pipes, +i) : [pipes[+i]]
        if (mode === 'remove') config.pipes = pipes.filter((p) => !selected.includes(p))
        else if (mode === 'reverse') {
          for (const link of selected) [link.from, link.to] = [link.to, link.from]
        } else return
        edit(config)
      }
      s.trial = null
    }
    if (a === 'addPack')
      return fit(spine(s.config)[0]?.separator == null ? 'chute-stage-parachute' : 'chute-parachute')
    if (a.startsWith('unfit-') || a.startsWith('discard-')) delete s.partMenu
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

    if (a === 'angleSnap') s.angleSnap = s.angleSnap === 15 ? 5 : s.angleSnap === 5 ? 0 : 15
    if (a === 'symmetry') s.symmetry = s.symmetry === 1 ? 2 : s.symmetry === 2 ? 4 : 1
    if (a.startsWith('discard-')) {
      const [, i, j, e] = a.split('-')
      const next = drop(s.config, +i, j == null ? undefined : +j, !!e)
      const top = +i === 0 && j == null && spine(next).length
      edit(next, s.loose, top ? editTop(currentFrame(), s.config, next) : currentFrame())
    }
    if (a.startsWith('remove-') || a === 'removeLast') {
      const entries = spine(s.config)
        .flatMap((n, i) => n.sides.map((m, j) => ({ m, i, j })))
        .filter((x) => x.m.slot === 'utility')
      const target = a === 'removeLast' ? entries.at(-1) : entries[Number(a.slice(7))]
      if (target) edit(drop(s.config, target.i, target.j))
    }
    if (a.startsWith('paint-')) {
      const paint = Number(a.slice(6))
      if (paints[paint] && paintTier(paint, s.system?.primaryColor) <= tier(s)) edit({ ...s.config, paint })
    }
    if (a === 'defaults') {
      edit(emptyDesign(s.system?.primaryColor), [], null)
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

  const showStaging = dialog(Staging, 'staging', 'stageEditor')
  const showPlanView = dialog(FlightPlan, 'plan', 'flightPlan')
  const showRename = dialog(Rename)
  function rename() {
    showRename('Rename vehicle', {
      name: s.name,
      save(name: string) {
        s.name = name
        save()
        modal.close()
        render()
      },
    })
  }
  return { moveStage, stagingAction, planAction, fit, editAssembly, rename }
}

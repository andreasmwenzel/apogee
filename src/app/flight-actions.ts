import type { Host, Navigation } from './controllers.ts'

import Confirm from '../ui/dialogs/Confirm.svelte'
import Report from '../ui/dialogs/Report.svelte'
import Transfer from '../ui/dialogs/Transfer.svelte'
import { displayState } from '../ui/surface.svelte.ts'
import { isHoldMode } from '../flight/wheels.ts'
import { planRoute, routeCost } from '../flight/routes.ts'
import { stats } from '../flight/propulsion.ts'
import { planTransfer } from '../flight/moon-transfer.ts'
import { modal, dialog } from './markup.ts'
function matches<T extends string>(command: string, choices: readonly T[]): command is T {
  return choices.some((choice) => choice === command)
}

// Called only with an active flight. Commands that open dialogs or edit a
// node handle their own repaint. Other commands refresh the HUD once.
export function flightAction(
  a: string,
  {
    s,
    send,
    notify,
    render,
    focus,
    editNode,
    expedition,
  }: Host<'s' | 'send' | 'notify' | 'render' | 'expedition'> & Pick<Navigation, 'focus' | 'editNode'>,
) {
  const { f } = s
  if (!f) return
  if (a === 'maneuver' || a === 'showNode') {
    if (!f.node && !send('node')) return
    s.editingNode = true
    if (a === 'maneuver') focus('track')
  }
  if (a === 'hideNode') s.editingNode = false
  if (a === 'atAp' || a === 'atPe') return editNode('angle', a === 'atAp' ? Math.PI : 0)
  if (a === 'disarm' && f.meeting) {
    send('removeNode')
    delete f.meeting
    notify('Rendezvous cancelled · Coasting')
    return render()
  }
  if (a === 'flyNode' && send(a)) {
    s.editingNode = false
    s.view = 'pad'
  }
  if (matches(a, ['finishBurn', 'untarget', 'removeNode', 'appendNode', 'execute', 'disarm', 'circularize']))
    send(a)
  if (matches(a, ['gear', 'dock', 'refuel', 'undock', 'land', 'return', 'relaunch', 'sample', 'eva'])) {
    if (!(a === 'relaunch' ? send(a, s.pilot === 'assist') : send(a)))
      return notify('Check fuel and flight conditions.')
  }
  if (a === 'eva') {
    if (f.eva) s.camera.shipZoom = s.zoom
    s.zoom = f.eva ? 1 : (s.camera.shipZoom ?? 1)
  }
  if (a === 'rcs' && !send('rcs') && !s.pause) {
    if (!f.eva)
      return notify(
        f.stages.some((stage) => stage.rcs)
          ? 'RCS propellant depleted'
          : 'Fit an RCS block in Assembly · Surface',
      )
    return notify(f.fieldTrip ? 'RCS empty · Refill at the pad' : 'RCS empty · Board to refill')
  }
  if (a === 'refillPack' && send(a)) notify('RCS refilled')
  if (a === 'recover' && f.landed && !f.eva) {
    if (f.survey && f.b.id === 2 && f.samples.includes(f.survey.site)) {
      const first = expedition.recover(f.survey.site)
      dialog(Report)(s.bodies[f.survey.site].name + ' expedition recovered', { s: displayState(s), first })
      return
    }
    dialog(Report)('Flight recovered', { s: displayState(s) })
    return
  }
  if (a === 'moons') {
    s.selected = f.b.children[0].id
    s.view = 'map'
    focus('near', true)
  }
  if (a === 'transfer') {
    const b = s.bodies[s.selected],
      plan = planTransfer(f, b) || planRoute(f, b)
    if (!plan) return notify('No clear window found. Try another parking orbit.')
    const remaining = stats(f.stages).dv
    if ('depart' in plan && plan.depart) {
      const cost = routeCost(plan)
      dialog(Transfer)('Fly to ' + b.name + '?', {
        name: b.name,
        delay: plan.depart - f.t,
        duration: plan.duration,
        estimate: cost,
        cost,
        remaining,
      })
      return
    }
    dialog(Transfer)('Fly to ' + b.name + '?', {
      name: b.name,
      duration: plan.duration,
      estimate: plan.dv + plan.capture,
      cost: plan.dv,
      remaining,
    })
    return
  }
  if (a === 'departPlanet') {
    if (!send('route', s.selected)) notify('Could not confirm the departure window.')
    modal.close()
  }
  if (a === 'depart') {
    send('transfer', s.selected)
    modal.close()
  }
  if (a === 'revert') {
    dialog(Confirm)('Revert flight?', {
      message:
        'End this flight and return your vehicle to the launchpad. Your design and records will be saved.',
      action: 'restart',
      label: 'Revert flight',
      text: 'Revert flight',
    })
    return
  }
  if (a === 'stage' && f.stageLocked) return notify('Manual staging locked')
  if (matches(a, ['abort', 'pause', 'warp', 'stage', 'stageLock', 'jump', 'wheels'])) send(a)
  if (a === 'warpUp' || a === 'warpDown') send('warp', a === 'warpUp' ? 'up' : 'down')
  if (a === 'warpStop') send('warp', 1)
  if (a === 'cut' || a === 'max') send('throttle', a === 'cut' ? 0 : 1)
  if (!s.career && a === 'auto') send('pilot', !f.auto)
  if (a.startsWith('hold-')) {
    const mode = a.slice(5)
    if (isHoldMode(mode)) send('hold', mode)
  }
  render()
}

import type { Host, Navigation } from './controllers.ts'

import { TestReport } from '../ui/research.tsx'
import { isHoldMode } from '../flight/wheels.ts'
import { planRoute, routeCost } from '../flight/routes.ts'
import { render as mount, h as element } from 'preact'
import { Orbit, Flame, Gauge, Timer } from 'lucide'
import { stats } from '../flight/propulsion.ts'
import { planTransfer } from '../flight/moon-transfer.ts'
import { num, time } from '../ui/components.tsx'
import { $, modal, button, row, escapeText, dialog } from './markup.ts'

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
  const { f, lab } = s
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
  if (matches(a, ['removeNode', 'appendNode', 'execute', 'disarm', 'circularize'])) send(a)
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
      dialog(
        s.bodies[f.survey.site].name + ' expedition recovered',
        '<p>' +
          escapeText(f.survey.material) +
          ' delivered to Terra. ' +
          (first ? 'Research awarded · +25 science' : 'Sample already catalogued.') +
          '</p><section>' +
          row(Timer, 'Mission time', time(f.t)) +
          row(Gauge, 'Landing score', f.survey.score, '/ 100') +
          row(Orbit, 'Research balance', s.science, 'science') +
          '</section>' +
          button('backToDeck', 'Expeditions', 'Return to expeditions', 'primary wide'),
      )
      return
    }
    dialog(
      'Flight recovered',
      `<p>${escapeText(s.name)} · ${f.b.name}</p><section>${row(Timer, 'Mission time', time(f.t))}${row(Gauge, 'Touchdown', num(f.touchdown?.speed ?? 0, 1), 'm/s')}${row(Flame, 'Peak temperature', num(f.peakHeat), 'K')}${row(Orbit, 'Samples', f.samples.length + (f.fieldSamples ?? 0))}</section>${f.testFlight ? '<div id="testReport"></div>' + button('researchAfterFlight', 'Research', 'Research · ' + lab.balance + ' science', 'soft wide') : ''}${button('restart', 'Back to launchpad', 'Back to launchpad', 'primary wide')}`,
    )
    if (f.testFlight) mount(element(TestReport, { f }), $('#testReport'))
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
      const required = routeCost(plan)
      const days = (t: number) => num(t / 86400, 1) + ' days'
      dialog(
        'Fly to ' + b.name + '?',
        `<p>Guidance will wait in parking orbit, burn for escape, correct course in solar orbit and capture at ${b.name}. ${s.worlds ? 'Ask the host to set warp.' : 'Time accelerates automatically.'} Moon encounters can disrupt insertion.</p><section>${row(Timer, 'Window opens in', days(plan.depart - f.t))}${row(Timer, 'Solar coast', days(plan.duration))}${row(Flame, 'Estimated delta-v', num(required), 'm/s')}${row(Gauge, 'Available delta-v', num(remaining), 'm/s')}</section>${button('departPlanet', 'Depart for ' + b.name, remaining < required ? 'Insufficient fuel' : 'Begin transfer', 'primary wide', remaining < required)}`,
      )
      return
    }
    dialog(
      'Fly to ' + b.name + '?',
      `<p>Guidance will wait for alignment, perform three instantaneous burns${s.worlds ? '. The host sets warp between maneuvers.' : ' and accelerate time between maneuvers.'} Use manual controls to cancel.</p><section>${row(Timer, 'Transfer coast', time(plan.duration))}${row(Flame, 'Estimated delta-v', num(plan.dv + plan.capture), 'm/s')}${row(Gauge, 'Available delta-v', num(remaining), 'm/s')}</section>${button('depart', 'Begin transfer', remaining < plan.dv ? 'Insufficient fuel' : 'Begin transfer', 'primary wide', remaining < plan.dv)}`,
    )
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
    dialog(
      'Revert flight?',
      '<p>End this flight and return your vehicle to the launchpad. Your design and records will be saved.</p>' +
        button('restart', 'Revert flight', 'Revert flight', 'primary wide'),
    )
    return
  }
  if (a === 'stage' && f.stageLocked) return notify('Manual staging locked')
  if (matches(a, ['abort', 'pause', 'warp', 'stage', 'stageLock', 'jump', 'wheels'])) send(a)
  if (a === 'warpUp' || a === 'warpDown') send('warp', a === 'warpUp' ? 'up' : 'down')
  if (a === 'warpStop') send('warp', 1)
  if (a === 'cut' || a === 'max') send('throttle', a === 'cut' ? 0 : 1)
  if (a === 'auto') send('pilot', !f.auto)
  if (a.startsWith('hold-')) {
    const mode = a.slice(5)
    if (isHoldMode(mode)) send('hold', mode)
  }
  render()
}

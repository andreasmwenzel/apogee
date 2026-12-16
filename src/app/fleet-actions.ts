import type { Host, Navigation, Events } from './controllers.ts'
import { required } from '../required.ts'
import type { Checkpoint } from '../flight/session.ts'
import type { Vessel } from '../fleet/registry.ts'
import { tankLevels, canExchange, rendezvousPlans, separation } from '../fleet/rendezvous.ts'
import { replaySnapshot } from '../fleet/registry.ts'
import { Tracking } from '../ui/tracking.tsx'
import { canPlan } from '../flight/maneuvers.ts'
import { render as mount, h as element } from 'preact'
import { tier, unlocked } from '../progress/program.ts'
import { design, emptyDesign } from '../vehicle/parts.ts'
import { Flame, Timer } from 'lucide'
import { stats } from '../flight/sim.ts'
import { num, time, dist } from '../ui/components.tsx'
import { modal, button, row, escapeText, dialog } from './markup.ts'

const fleetCommands = new Set(['previousShip', 'nextShip', 'tracking', 'newCraft', 'spaceCenter'])
const vesselCommands = new Set([
  'take',
  'revisit',
  'repeat',
  'locate',
  'visit',
  'give',
  'receive',
  'economy',
  'fast',
])
export function isFleetAction(command: string) {
  return fleetCommands.has(command) || vesselCommands.has(command.split('-', 1)[0])
}
export function createFleetActions({
  s,
  runtime,
  vessels,
  save,
  send,
  action,
  render,
  notify,
  science,
  newSession,
  checkpointFlight,
  resetCamera,
  openMap,
  selectTarget,
}: Host<'s' | 'runtime' | 'vessels' | 'save' | 'send' | 'action' | 'render' | 'notify' | 'newSession'> &
  Pick<Navigation, 'resetCamera' | 'openMap' | 'selectTarget'> &
  Pick<Events, 'science' | 'checkpointFlight'>) {
  function openTracking() {
    if (s.count || s.f?.end) return
    checkpointFlight()
    modal.dataset.kind = 'tracking'
    modal.replaceChildren()
    const root = document.createElement('div')
    modal.append(root)
    mount(element(Tracking, { s, entries: vessels.entries, activeId: vessels.active?.id }), root)
    modal.showModal()
  }
  function park(terminal?: 'lost' | 'recovered' | 'retired') {
    vessels.park(runtime.session, terminal)
    if (runtime.workshop) {
      Object.assign(s, runtime.workshop)
      runtime.workshop = null
    }
    Object.assign(s, {
      view: 'pad',
      editingNode: false,
      controls: false,
      clean: false,
      objectId: null,
      lightPanel: false,
      conditions: false,
      minimap: false,
      breakup: undefined,
    })
    runtime.credit = 0
    modal.close()
    resetCamera()
  }
  function returnToPort(designSource: Vessel | null, build: boolean) {
    park()
    if (build && !designSource)
      Object.assign(s, { config: emptyDesign(), name: 'Untitled', category: 'pod', search: '' })
    if (designSource) {
      const { name, checkpoint } = designSource
      const { config, origin } = checkpoint.flight
      Object.assign(s, {
        name,
        config: design(config),
        site: origin,
        scale: checkpoint.scale,
        rotation: checkpoint.rotation,
        offset: checkpoint.offset,
      })
    }
    if (build || vessels.fleet.some((entry) => entry.name === s.name)) {
      const base = s.name.replace(/ · [0-9]+$/, '')
      let i = 1
      const names = new Set(vessels.entries.map((e) => e.name))
      while (names.has(s.name)) s.name = base.slice(0, 16) + ' · ' + ++i
    }
    s.past = []
    s.future = []
    newSession()
    save()
    action(build ? 'build' : 'pad')
  }
  function boardFlight(checkpoint: Checkpoint, name: string, existing = false) {
    if (!existing) park()
    runtime.workshop ??= {
      site: s.site,
      scale: s.scale,
      offset: s.offset,
      rotation: s.rotation,
      config: s.config,
      name: s.name,
      past: s.past,
      future: s.future,
    }
    newSession(existing ? checkpoint : replaySnapshot(checkpoint, vessels.clock))
    const boarded = required(s.f)
    if (!existing) {
      vessels.begin(name, runtime.session)
      s.owned = vessels.objects(s.bodies, s.scale)
    }
    Object.assign(s, {
      config: boarded.config,
      site: boarded.origin,
      scale: runtime.session.state.scale,
      rotation: runtime.session.state.rotation,
      offset: runtime.session.state.offset,
      name,
      view: 'pad',
      past: [],
      future: [],
    })
    runtime.session.state.steer =
      runtime.session.state.trim =
      runtime.session.state.yaw =
      runtime.session.state.bank =
        0
    send('pause', true)
    const interrupted = boarded.meeting
    if (interrupted) {
      send('removeNode')
      delete boarded.meeting
      runtime.session.state.warp = 1
    }
    checkpointFlight()
    resetCamera()
    render()
    if (interrupted) {
      const target = s.owned.find((o) => o.id === interrupted)
      if (target?.mode === 'coast' && target.b === boarded.b) visitVessel(interrupted, 'replan')
      else notify('Rendezvous cancelled · Target no longer in orbit here')
    } else if (vessels.active?.mode === 'impact') notify(name + ' · Impact course · Paused at 1×')
    else notify(name + ' · Paused')
  }
  function visitVessel(id: string, command: string) {
    const other = s.owned.find((o) => o.id === id)
    const f = s.f
    if (!other || !f || f.b !== other.b || !canPlan(f) || f.node) return
    const target = other.at(f.t)
    const name = escapeText(other.name)
    const { range, speed } = separation(f, target)
    if (canExchange(f, other)) {
      if (command === 'give' || command === 'receive') {
        const kg = vessels.transfer(
          runtime.session,
          id,
          command === 'give',
          Number(required(modal.querySelector('input')).value),
        )
        if (!kg) return notify('No spare fuel or tank space.')
        modal.close()
        if (!science({ type: 'exchange' })) notify(num(kg) + ' kg transferred · ' + other.name)
        return render()
      }
      const own = tankLevels(f),
        remote = tankLevels(target)
      const capacity = Math.max(
        Math.min(own.fuel, remote.full - remote.fuel),
        Math.min(remote.fuel, own.full - own.fuel),
      )
      dialog(
        'Formation with ' + name,
        '<p>' +
          dist(range) +
          ' separation · ' +
          num(speed, 2) +
          ' m/s relative. Transfer fuel between attached tanks within 100 m and below 1 m/s.</p><section>' +
          row(Flame, escapeText(s.name), num(own.fuel) + ' / ' + num(own.full), 'kg') +
          row(Flame, name, num(remote.fuel) + ' / ' + num(remote.full), 'kg') +
          '</section><h3>Fuel to transfer · <output>' +
          Math.min(1000, Math.floor(capacity)) +
          '</output> kg</h3><input aria-label="Fuel in kilograms" type="range" min="0" max="' +
          Math.floor(capacity) +
          '" value="' +
          Math.min(1000, Math.floor(capacity)) +
          '">' +
          '<div class="choices">' +
          button(
            'give-' + id,
            'Send fuel',
            'Send fuel',
            'soft',
            own.fuel < 1 || remote.full - remote.fuel < 1,
          ) +
          button(
            'receive-' + id,
            'Receive fuel',
            'Receive fuel',
            'primary',
            remote.fuel < 1 || own.full - own.fuel < 1,
          ) +
          '</div>' +
          button('take-' + id, 'Fly other vessel', 'Fly ' + name, 'wide soft'),
        'formation',
      )
      const input = required(modal.querySelector('input'))
      input.oninput = () => (required(modal.querySelector('output')).value = input.value)
      return
    }
    const plans = rendezvousPlans(f, target)
    if (command === 'fast' || command === 'economy') {
      const plan = plans[command === 'fast' ? 1 : 0]
      if (!plan || plan.dv > stats(f.stages).dv) return
      f.node = plan.node
      if (!send('execute')) {
        delete f.node
        return notify('No safe approach. Try a different orbit.')
      }
      f.meeting = id
      modal.close()
      s.editingNode = false
      s.view = 'pad'
      checkpointFlight()
      return render()
    }
    const dv = stats(f.stages).dv
    dialog(
      'Rendezvous with ' + name,
      (command === 'replan'
        ? '<p>Flight interrupted. The target may have moved. Choose a new approach before burning.</p>'
        : '') +
        '<p>' +
        dist(range) +
        ' away · ' +
        num(dv) +
        ' m/s available. Three burns will bring you alongside for fuel transfer. Cancel the maneuver to fly manually.</p>' +
        (plans.length
          ? plans
              .map(
                (plan, i) =>
                  '<section>' +
                  row(Timer, i ? 'Fast approach' : 'Lowest fuel', time(plan.eta)) +
                  row(Flame, 'Cost', num(plan.dv, 1), 'm/s') +
                  button(
                    (i ? 'fast-' : 'economy-') + id,
                    i ? 'Fly fast approach' : 'Fly economical approach',
                    plan.dv > dv
                      ? 'Insufficient fuel'
                      : 'Start rendezvous · ' + plan.turns + (plan.turns === 1 ? ' lap' : ' laps'),
                    (i ? 'soft' : 'primary') + ' wide',
                    plan.dv > dv,
                  ) +
                  '</section>',
              )
              .join('')
          : '<p>No safe path from this orbit. Move clear of the atmosphere and moon orbits first.</p>'),
      'formation',
    )
  }
  function fleetAction(a: string): void {
    if (a === 'tracking') return openTracking()
    if (a === 'previousShip' || a === 'nextShip') {
      const ships = vessels.fleet.sort((a, b) => a.number - b.number)
      if (!ships.length || (ships.length === 1 && vessels.active)) return openTracking()
      const current = vessels.active ? ships.findIndex((ship) => ship === vessels.active) : -1
      const next =
        current < 0
          ? ships[ships.length - 1]
          : ships[(current + ships.length + (a === 'nextShip' ? 1 : -1)) % ships.length]
      return fleetAction('take-' + next.id)
    }
    if (a === 'spaceCenter' || a === 'newCraft') return returnToPort(null, a === 'newCraft')
    const [op, id, index] = a.split('-')
    if (['visit', 'give', 'receive', 'economy', 'fast'].includes(op)) return visitVessel(id, op)
    const entry = vessels.find(id)
    if (!entry) return
    if (op === 'locate') {
      modal.close()
      openMap()
      selectTarget(vessels.active === entry ? 'active' : id, 'inspect', true)
      return render()
    }
    if (!unlocked(entry.checkpoint.flight.config, tier(s)))
      return notify('Switch to Sandbox to use these parts.')
    if (op === 'repeat') return returnToPort(entry, true)
    if (op === 'revisit') {
      const point = entry.history[Number(index)]?.checkpoint
      if (point) return boardFlight(point, entry.name + ' · Replay')
    }
    if (op === 'take') {
      if (vessels.active === entry) {
        modal.close()
        return action('pad')
      }
      if (['lost', 'retired', 'recovered'].includes(entry.mode)) return
      const cancelled = s.f?.node?.armed
      park()
      const checkpoint = vessels.take(id)
      if (checkpoint) boardFlight(checkpoint, entry.name, true)
      if (cancelled) notify('Previous burn cancelled · ' + entry.name + ' paused')
    }
  }

  return { park, openTracking, boardFlight, fleetAction }
}

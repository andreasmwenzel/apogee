import type { Host, Navigation, Events } from './controllers.ts'
import { required } from '../required.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import type { ArchiveMode, Vessel } from '../fleet/registry.ts'
import { tankLevels, canExchange, rendezvousPlans, separation } from '../fleet/rendezvous.ts'
import { isArchived, replaySnapshot } from '../fleet/registry.ts'
import Tracking from '../ui/tracking/Tracking.svelte'
import { stationPlans, range as stationRange, canDock } from '../flight/docking.ts'
import { canPlan } from '../flight/maneuvers.ts'
import { displayState } from '../ui/surface.svelte.ts'
import { tier, unlocked } from '../progress/program.ts'
import { design, emptyDesign } from '../vehicle/parts.ts'
import Formation from '../ui/dialogs/Formation.svelte'
import Rendezvous from '../ui/dialogs/Rendezvous.svelte'
import { stats } from '../flight/sim.ts'
import { num } from '../ui/components/model.ts'
import { modal, dialog } from './markup.ts'

const fleetCommands = new Set(['previousShip', 'nextShip', 'tracking', 'newCraft', 'spaceCenter'])
const vesselCommands = new Set(['take', 'revisit', 'repeat', 'locate', 'visit', 'economy', 'fast', 'target'])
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
    if (s.f?.end) return
    checkpointFlight()
    dialog(Tracking, 'tracking')('', {
      s: displayState(s),
      entries: vessels.entries,
      activeId: vessels.active?.id,
    })
  }
  function park(terminal?: ArchiveMode) {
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
      Object.assign(s, {
        config: emptyDesign(s.system?.primaryColor),
        name: 'Untitled',
        category: 'pod',
        search: '',
      })
    if (designSource) {
      const { name, checkpoint } = designSource
      const { config, origin } = checkpoint.flight
      Object.assign(s, {
        name,
        config: design(config),
        site: origin,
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
  function boardFlight(checkpoint: Checkpoint, name: string, existing = false, parent?: string) {
    if (!existing) park()
    runtime.workshop ??= {
      site: s.site,
      offset: s.offset,
      config: s.config,
      name: s.name,
      past: s.past,
      future: s.future,
    }
    newSession(existing ? checkpoint : replaySnapshot(checkpoint, vessels.clock))
    const boarded = required(s.f)
    if (!existing) {
      vessels.begin(name, runtime.session, parent)
      s.owned = vessels.objects(s.bodies)
    }
    Object.assign(s, {
      config: boarded.config,
      site: boarded.origin,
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
      while (boarded.node || boarded.manualBurn) if (!send('removeNode')) break
      delete boarded.meeting
      runtime.session.state.warp = 1
    }
    checkpointFlight()
    runtime.boarded?.()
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
    if (!f || !canPlan(f) || f.node) return
    if (id === 'meridian') {
      if (!canDock(f)) return
      if (command === 'economy' || command === 'fast' || command === 'target') {
        if (!send('dock', command)) return notify('No safe approach from this orbit.')
        modal.close()
        if (command === 'target') s.view = 'pad'
        else openMap()
        checkpointFlight()
        return render()
      }
      return dialog(Rendezvous, 'formation')('Meridian station', {
        plans: stationPlans(f),
        range: stationRange(f),
        replan: false,
        dv: stats(f.stages).dv,
        id,
      })
    }
    if (!other || f.b !== other.b) return
    const target = other.at(f.t)
    const name = other.name
    const { range, speed } = separation(f, target)
    if (canExchange(f, other)) {
      const own = tankLevels(f),
        remote = tankLevels(target)
      const capacity = Math.max(
        Math.min(own.fuel, remote.full - remote.fuel),
        Math.min(remote.fuel, own.full - own.fuel),
      )
      dialog(Formation, 'formation')('Formation with ' + name, {
        own,
        remote,
        name: s.name,
        other: name,
        id,
        range,
        speed,
        capacity,
        transfer(direction: 'send' | 'receive', amount: number) {
          const kg = vessels.transfer(runtime.session, id, direction === 'send', amount)
          if (!kg) return notify('No spare fuel or tank space.')
          runtime.snapshot?.()
          modal.close()
          if (!science({ type: 'exchange' })) notify(num(kg) + ' kg transferred · ' + other.name)
          render()
        },
      })
      return
    }
    const plans = rendezvousPlans(f, target)
    if (command === 'fast' || command === 'economy') {
      const plan = plans[command === 'fast' ? 1 : 0]
      if (!plan || !runtime.session.planMeeting(id, plan.node)) return
      modal.close()
      openMap()
      checkpointFlight()
      return render()
    }
    const dv = stats(f.stages).dv
    dialog(Rendezvous, 'formation')('Rendezvous with ' + name, {
      plans,
      range,
      replan: command === 'replan',
      dv,
      id,
    })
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
    if (['visit', 'economy', 'fast', 'target'].includes(op)) return visitVessel(id, op)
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
      if (point) return boardFlight(point, entry.name + ' · Replay', false, entry.id)
    }
    if (op === 'take') {
      if (vessels.active === entry) {
        modal.close()
        return action('pad')
      }
      if (isArchived(entry.mode)) return
      const cancelled = s.f?.node?.armed
      park()
      const checkpoint = vessels.take(id)
      if (checkpoint) boardFlight(checkpoint, entry.name, true)
      if (cancelled) notify('Previous burn cancelled · ' + entry.name + ' paused')
    }
  }

  return { park, openTracking, boardFlight, fleetAction }
}

import { isVessel, vesselMode, type FleetState } from './registry.ts'
import { validImpactSettings, type ImpactSettings } from '../flight/impact-settings.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import { model } from '../flight/history.ts'
import type { Flight } from '../flight/sim.ts'
import type { Laboratory } from '../progress/career.ts'
import { record, list, finite, integer } from '../validation.ts'

export function leaveBlocker(f: Flight | null, interaction?: string) {
  if (!f || f.end) return
  if (interaction) return 'Finish ' + interaction + ' first.'
  if (f.landing) return 'Wait for touchdown to settle.'
  if (f.throttle || f.thrust || f.jets) return 'Cut thrust before leaving flight.'
  if (!['coast', 'surface', 'docked'].includes(vesselMode(f)))
    return 'Reach a stable orbit, land or dock before leaving flight.'
}

export interface Progress {
  lab: Laboratory
  best: number
  science: number
  orbits: number[]
  medals: number[]
}
export interface World {
  impacts?: ImpactSettings
  fleet: FleetState
  offset: number
  progress: Progress
  launchSnapshot?: string
  segmentSnapshot?: string
}
export interface Save {
  format: 1
  model: typeof model
  system: string
  mode: 'career' | 'sandbox'
  operation: string
  world: World
  // Workshop and personal designs follow the newest edit across a rewind.
  workshop: string
  restoredFrom?: string
}

const key = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
function validProgress(p: unknown): p is Progress {
  if (!record(p) || !record(p.lab)) return false
  const lab = p.lab
  return (
    finite(p.science) &&
    finite(p.best) &&
    list(p.orbits) &&
    p.orbits.every(integer) &&
    list(p.medals) &&
    p.medals.every(integer) &&
    integer(lab.level) &&
    lab.level >= 1 &&
    lab.level <= 7 &&
    finite(lab.balance) &&
    finite(lab.best) &&
    integer(lab.launches) &&
    list(lab.earned) &&
    lab.earned.every((x) => typeof x === 'string')
  )
}
export function validFleet(value: unknown): value is FleetState {
  if (
    !record(value) ||
    !finite(value.clock) ||
    value.clock < 0 ||
    value.clock >= 253402300800 ||
    !integer(value.serial) ||
    value.serial < 0 ||
    !list(value.entries) ||
    !value.entries.every(isVessel)
  )
    return false
  const ids = new Set<string>(),
    numbers = new Set<number>()
  for (const entry of value.entries) {
    if (
      !key(entry.id) ||
      ids.has(entry.id) ||
      !integer(entry.number) ||
      entry.number < 1 ||
      entry.number > value.serial ||
      numbers.has(entry.number) ||
      entry.savedAt > value.clock + 1e-5
    )
      return false
    ids.add(entry.id)
    numbers.add(entry.number)
    const cp = entry.checkpoint
    if (
      entry.id === value.active &&
      (Math.abs(cp.epoch + cp.flight.t - value.clock) > 1e-5 || Math.abs(entry.savedAt - value.clock) > 1e-5)
    )
      return false
  }
  return value.active === undefined || (key(value.active) && ids.has(value.active))
}
function valid(value: unknown): value is Save {
  if (
    !record(value) ||
    value.format !== 1 ||
    !record(value.model) ||
    value.model.engine !== model.engine ||
    value.model.catalogue !== model.catalogue ||
    value.model.format !== model.format ||
    !key(value.system) ||
    !key(value.operation) ||
    (value.mode !== 'career' && value.mode !== 'sandbox') ||
    (value.restoredFrom !== undefined && !key(value.restoredFrom)) ||
    typeof value.workshop !== 'string' ||
    !record(value.world)
  )
    return false
  const workshop: unknown = JSON.parse(value.workshop)
  const w = value.world
  return (
    record(workshop) &&
    record(workshop.workshops) &&
    list(workshop.blueprints) &&
    validProgress(w.progress) &&
    finite(w.offset) &&
    (w.impacts === undefined || (value.mode === 'sandbox' && validImpactSettings(w.impacts))) &&
    validFleet(w.fleet) &&
    (w.launchSnapshot === undefined || key(w.launchSnapshot)) &&
    (w.segmentSnapshot === undefined || key(w.segmentSnapshot))
  )
}
export function tuned(cp: Checkpoint) {
  return cp.mode === 'debug' || !!cp.impacts || !!cp.flight?.impacts
}
// Never trust a saved flag to authorize simulation changes.
export function tunedWorld(world: World) {
  return (
    !!world.impacts ||
    world.fleet.entries.some(
      (e) =>
        tuned(e.checkpoint) ||
        e.history.some((h) => h.checkpoint && tuned(h.checkpoint)) ||
        e.debris?.groups.some((g) => g.debug || g.impacts),
    )
  )
}
export function parseSave(json: string, system: string, mode?: string, developerMode = false) {
  const value: unknown = JSON.parse(json)
  if (!valid(value) || value.system !== system || (mode !== undefined && value.mode !== mode))
    throw Error('Invalid system snapshot')
  if ((!developerMode || value.mode !== 'sandbox') && tunedWorld(value.world))
    throw Error('Developer physics unavailable')
  return value
}
export function rewind(current: Save, target: Save, operation: string): Save {
  if (current.system !== target.system || current.mode !== target.mode) throw Error('Wrong system')
  return { ...current, operation, world: target.world, restoredFrom: target.operation }
}

import type { Flight } from '../flight/sim.ts'
import type { FlightEvent } from '../flight/session.ts'
import { record, list, integer, finite } from '../validation.ts'
import { geometry } from '../vehicle/assembly.ts'
import { partsAtTier } from '../vehicle/catalog.ts'

// Each research gate combines one flight result with a science budget.
// Side projects let players choose how to fund the next set of hardware.
export const autoExecuteTier = 7
export const ranks = [
  { name: 'Sounding rockets', cost: 0 },
  { name: 'High altitude', cost: 10, gate: 'climb' },
  { name: 'Orbital flight', cost: 20, gate: 'space' },
  { name: 'Orbital logistics', cost: 30, gate: 'orbit' },
  { name: 'Lunar operations', cost: 40, gate: 'selene' },
  { name: 'Deep space', cost: 55, gate: 'sample' },
  { name: 'Heavy lift', cost: 70, gate: 'planet' },
]
export const projects = (
  [
    ['climb', 1, 'First light', 'Reach 10 km above Terra', 5],
    ['stage', 2, 'Clean separation', 'Drop a spent stage above 1 km with under 5% fuel', 5],
    ['record', 1, 'Black box', 'Carry a flight recorder to 15 km', 5],
    ['space', 2, 'Edge of space', 'Cross Terra’s atmosphere', 10],
    ['camera', 2, 'Blue marble', 'Carry a survey camera above the atmosphere', 10],
    ['recover', 2, 'Safe return', 'Land a capsule after reaching 10 km', 10],
    ['orbit', 3, 'First orbit', 'Establish a stable orbit around Terra', 20],
    ['relay', 3, 'Signal lock', 'Orbit Terra with a relay dish', 10],
    ['precision', 3, 'Circular orbit', 'Hold an orbit with Ap and Pe within 5 km', 15],
    ['sync', 4, 'In sync', 'Match another pilot’s orbital period within 1%', 15],
    ['dock', 4, 'Port of call', 'Dock with Meridian station', 15],
    ['exchange', 4, 'Supply line', 'Transfer fuel to or from another ship', 15],
    ['selene', 4, 'Far side', 'Enter Selene orbit from Terra', 25],
    ['sample', 5, 'Footprints', 'Collect a sample on Selene', 35],
    ['return', 5, 'Homecoming', 'Land on Terra with a Selene sample', 50],
    ['sister', 5, 'Outer moons', 'Orbit Ember or Frost from Terra', 20],
    ['planet', 6, 'Interplanetary', 'Orbit another planet from Terra', 50],
    ['deep', 6, 'Long baseline', 'Orbit another planet with a science bay', 25],
    ['ice', 7, 'Ice core', 'Collect a surface sample on Frost', 40],
    ['basalt', 1, 'Volcanology', 'Sample the basalt shelf on Terra', 5],
    ['relaySite', 1, 'Range telemetry', 'Downlink the Terra range station', 5],
    ['grove', 1, 'Biosphere', 'Collect pollen at Cedar Hollow', 5],
    ['quartz', 1, 'Piezoelectricity', 'Survey the quartz ridge', 5],
    ['uplink', 1, 'Triangulation', 'Calibrate the southern beacon', 5],
  ] as const
).map(([id, level, name, description, points]) => ({ id, level, name, description, points }))
export type Project = (typeof projects)[number]
export const projectById: Record<string, Project> = Object.fromEntries(projects.map((p) => [p.id, p]))
export interface Laboratory {
  level: number
  balance: number
  earned: string[]
  launches: number
  best: number
}
export function laboratory(input: unknown = {}): Laboratory {
  const save = record(input) ? input : {}
  return {
    level: integer(save.level) && save.level >= 1 && save.level <= ranks.length ? save.level : 1,
    balance: finite(save.balance) ? save.balance : 0,
    earned: list(save.earned) ? save.earned.filter((id) => typeof id === 'string') : [],
    launches: integer(save.launches) ? save.launches : 0,
    best: finite(save.best) ? save.best : 0,
  }
}
export function research(lab: Laboratory) {
  const next = ranks[lab.level]
  if (!next?.gate) return
  const gate = projectById[next.gate]
  return {
    ...next,
    gate,
    parts: partsAtTier(lab.level + 1),
    ready: lab.earned.includes(gate.id) && lab.balance >= next.cost,
  }
}
export function unlock(lab: Laboratory) {
  const next = research(lab)
  if (!next?.ready) return false
  lab.balance -= next.cost
  lab.level++
  return true
}
export function beginTest(lab: Laboratory, f: Flight) {
  f.testFlight = { number: ++lab.launches, earned: [], separations: [], previous: lab.best }
}
const fieldIds: Record<string, Project['id']> = {
  relay: 'relaySite',
  basalt: 'basalt',
  grove: 'grove',
  quartz: 'quartz',
  uplink: 'uplink',
}
export function surveyed(lab: Laboratory) {
  return Object.keys(fieldIds).filter((id) => lab.earned.includes(fieldIds[id]))
}
export function credit(lab: Laboratory, f: Flight, event?: Partial<FlightEvent> & { spread?: number }) {
  if (!f?.testFlight || f.origin !== 2) return []
  const earned: Project[] = []
  const run = f.testFlight
  function award(id: Project['id']) {
    if (!id || lab.earned.includes(id)) return
    const project = projectById[id]
    lab.earned.push(id)
    lab.balance += project.points
    run.earned.push(id)
    earned.push(project)
  }
  if (event?.site && event.type === 'sample') award(fieldIds[event.site])
  if (f.fieldTrip) return earned
  function equipped(index: number) {
    if (f.capsule || !f.config.mounts.some((p) => p.index === index)) return false
    const { rows, sideRank } = geometry(f.hull ?? f.config, f.stages.length)
    return rows.some(({ n }) =>
      n.sides.some(
        (m) => m.slot === 'utility' && m.index === index && (!m.onRadial || f.stages.length >= sideRank),
      ),
    )
  }
  const body = f.b.id
  if (body === 2) {
    const peak = (f.testFlight.terraPeak = Math.max(f.testFlight.terraPeak ?? 0, event?.altitude ?? 0))
    lab.best = Math.max(peak, lab.best)
    if (peak >= 10000) award('climb')
    if (peak >= 15000 && equipped(3)) award('record')
    if (peak >= f.b.H) {
      award('space')
      if (equipped(0)) award('camera')
    }
    if (event?.type === 'staged' && (event.altitude ?? 0) >= 1000) {
      const spent = f.testFlight.separations.at(-1)
      if (spent && spent.fuel < spent.full * 0.05) award('stage')
    }
    if (f.orbit) {
      award('orbit')
      if (equipped(1)) award('relay')
      if ((event?.spread ?? Infinity) <= 5000) award('precision')
    }
    if (f.docked) award('dock')
    if (f.landed && f.capsule && peak >= 10000) award('recover')
    if (f.landed && f.samples.includes(6)) award('return')
  }
  if (event?.type === 'sync') award('sync')
  if (event?.type === 'exchange') award('exchange')
  if (f.orbit && body === 6) award('selene')
  if (f.orbit && [7, 8].includes(body)) award('sister')
  if (f.orbit && [1, 3, 4, 5].includes(body)) {
    award('planet')
    if (equipped(4)) award('deep')
  }
  if (f.samples.includes(6)) award('sample')
  if (f.samples.includes(8)) award('ice')
  return earned
}

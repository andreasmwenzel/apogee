import { available, design, starter } from './parts.js'

// Each research gate combines one flight result with a science budget.
// Side projects let players choose how to fund the next set of hardware.
export const ranks = [
  { name: 'Sounding rockets', cost: 0 },
  { name: 'High altitude', cost: 10, gate: 'climb' },
  { name: 'Orbital flight', cost: 20, gate: 'space' },
  { name: 'Orbital logistics', cost: 30, gate: 'orbit' },
  { name: 'Lunar operations', cost: 40, gate: 'selene' },
  { name: 'Deep space', cost: 55, gate: 'sample' },
  { name: 'Heavy lift', cost: 70, gate: 'planet' },
]
export const projects = [
  ['climb', 1, 'First light', 'Reach 10 km above Terra', 5],
  ['stage', 1, 'Clean separation', 'Drop a spent stage above 1 km with under 5% fuel', 5],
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
].map(([id, level, name, description, points]) => ({ id, level, name, description, points }))
export const projectById = Object.fromEntries(projects.map((p) => [p.id, p]))
export function laboratory(save = {}) {
  return { level: 1, balance: 0, earned: [], launches: 0, best: 0, ...save }
}
export function research(lab) {
  const next = ranks[lab.level]
  if (!next) return
  const gate = projectById[next.gate]
  return {
    ...next,
    gate,
    parts: available(lab.level + 1).filter((p) => p.tier === lab.level + 1),
    ready: lab.earned.includes(gate.id) && lab.balance >= next.cost,
  }
}
export function unlock(lab) {
  const next = research(lab)
  if (!next?.ready) return false
  lab.balance -= next.cost
  lab.level++
  return true
}
export function careerDesign(level) {
  if (level <= 1) return design(starter)
  if (level === 2) return design({ ...starter, tank: 3 })
  if (level === 3) return design({ ...starter, tank: 4, engine: 10, upper: 8, boost: 3 })
  return design()
}
export function beginTest(lab, f) {
  f.testFlight = { number: ++lab.launches, earned: [], separations: [], previous: lab.best }
}
const fieldIds = { relay: 'relaySite', basalt: 'basalt', grove: 'grove', quartz: 'quartz', uplink: 'uplink' }
export function surveyed(lab) {
  return Object.keys(fieldIds).filter((id) => lab.earned.includes(fieldIds[id]))
}
export function credit(lab, f, event) {
  if (!f?.testFlight || f.origin !== 2) return []
  const earned = []
  function award(id) {
    if (!id || lab.earned.includes(id)) return
    const project = projectById[id]
    lab.earned.push(id)
    lab.balance += project.points
    f.testFlight.earned.push(id)
    earned.push(project)
  }
  if (event?.site && event.type === 'sample') award(fieldIds[event.site])
  if (f.fieldTrip) return earned
  const equipped = (index) => f.config.mounts.some((p) => p.index === index)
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
    if (event?.type === 'staged' && event.altitude >= 1000) {
      const spent = f.testFlight.separations.at(-1)
      if (spent && spent.fuel < spent.full * 0.05) award('stage')
    }
    if (f.orbit) {
      award('orbit')
      if (equipped(1)) award('relay')
      if (event?.spread <= 5000) award('precision')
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

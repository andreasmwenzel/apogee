import type { Log, Debrief } from './types.ts'
export const routes = ['Selene', 'Ember', 'Frost']
export const chapters = ['Ascent', 'Docking', 'Landing']
const locationNames = [
  ['Meridian • A1', 'Mare Vale'],
  ['Meridian • B2', 'Cinder Rift'],
  ['Meridian • C3', 'Polaris Icefield'],
]

export function brief(index: number, name: string, shift = 0) {
  const leg = index % 3,
    level = Math.floor(index / 3)
  const height = [70, 100, 135][level] + Math.round(shift * 4)
  return {
    leg,
    level,
    site: leg ? locationNames[level][leg - 1] : 'Terra • ' + height + ' km',
    title: [
      ['First light', 'Sunward', 'Mare Vale'],
      ['Afterglow', 'Carousel', 'Cinder Rift'],
      ['Nightfall', 'Eclipse', 'Polaris'],
    ][level][leg],
    task: [
      'Fly ' +
        name +
        ' into a ' +
        height +
        ' km orbit above Terra. Steer the gravity turn, shed spent stages and time your final burn.',
      [
        'Bring the capsule to Meridian. Center the docking port and ease in below 1.5 m/s to load the lunar lander.',
        'Track the rotating port on Meridian. Match its drift and close at 1 m/s or less to take on descent fuel.',
        'Follow the outer port into shadow. Arrest your drift and capture below 0.7 m/s.',
      ][level],
      'Put the lander down inside the ' +
        [6, 4.5, 3.5][level] +
        ' m beacon on ' +
        routes[level] +
        '. Cancel sideways drift and brake below ' +
        [3, 2.5, 2][level] +
        ' m/s before contact.',
    ][leg],
  }
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}

export function records(data?: unknown) {
  return Array.from({ length: 9 }, (_, i) => {
    const item: unknown = Array.isArray(data) ? data[i] : undefined
    const entry = item && typeof item === 'object' ? item : {}
    const best = 'best' in entry ? count(entry.best) : 0
    return {
      returned: 'returned' in entry && entry.returned === true,
      clears: 'clears' in entry ? count(entry.clears) : 0,
      contracts: 'contracts' in entry && typeof entry.contracts === 'number' ? entry.contracts & 6 : 0,
      best: best <= 100 ? best : 0,
      attempts: 'attempts' in entry ? count(entry.attempts) : 0,
    }
  })
}
export function logResult(log: Log, index: number, result: Pick<Debrief, 'success' | 'score'>) {
  const entry = log[index]
  const previous = entry.best
  entry.attempts++
  if (result.success) entry.clears++
  if (result.success) entry.best = Math.max(previous, Math.max(1, Math.min(100, Math.round(result.score))))
  return previous
}
export function reserve(log: Log, index: number) {
  return index % 3 ? log[index - 1].best / 100 : 0
}
export function medal(score: number) {
  return score >= 90 ? 'Gold' : score >= 75 ? 'Silver' : score ? 'Bronze' : ''
}

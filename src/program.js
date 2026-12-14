import { period } from './maneuvers.js'
import { available } from './parts.js'

export const missions = [
  ['First orbit', 'Reach stable orbit around Terra.', 20],
  ['Far side', 'Enter orbit around Selene after leaving Terra.', 25],
  ['Footprints', 'Collect a sample on Selene.', 35],
  ['Homecoming', 'Recover the crew and a Selene sample on Terra.', 50],
  ['In sync', 'Coast around the same world as another pilot with orbital periods within 1%.', 15],
]
export function periodGap(f, peer) {
  if (!f || peer.b.id !== f.b.id) return Infinity
  const local = period(f)
  return Math.abs(local - peer.duration) / Math.min(local, peer.duration)
}

export function fleetMilestone(fleet, f) {
  if (fleet.sharing && fleet.peers.some((peer) => periodGap(f, peer) <= 0.01)) return 4
}

export function milestone(event, f) {
  if (f?.origin !== 2) return
  if (event.type === 'orbit' && f.b.id === 2) return 0
  if (event.type === 'orbit' && f.b.id === 6) return 1
  if (event.type === 'sample' && f.b.id === 6) return 2
  if (event.type === 'landed' && f.b.id === 2 && f.samples.includes(6)) return 3
}
export function tier(s) {
  return s.career ? s.lab.level : Infinity
}
export function unlocked(config, level) {
  return available().every(
    (p) =>
      p.tier <= level ||
      (p.slot === 'utility' ? !config.mounts.some((m) => m.index === p.index) : config[p.slot] !== p.index),
  )
}

const key = 'apogee-flight-v1'
export function storeFlight(session, name) {
  if (!session.state.f || session.state.f.end) return false
  try {
    localStorage.setItem(key, JSON.stringify({ name, checkpoint: session.snapshot() }))
    return true
  } catch {
    return false
  }
}
export function savedFlight() {
  try {
    const data = JSON.parse(localStorage.getItem(key))
    if (data?.checkpoint?.version === 1 && data.checkpoint.flight) return data
  } catch {}
}

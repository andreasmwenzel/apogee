import { localKey } from '../app/storage.ts'
import type { Flight } from '../flight/sim.ts'
import { isCheckpoint } from '../flight/checkpoint.ts'
import { type Session } from '../flight/session.ts'
import { record } from '../validation.ts'
import type { Design } from '../vehicle/parts.ts'
interface PeerOrbit {
  b: { id: number }
  duration: number
}
import { period } from '../flight/maneuvers.ts'
import { hardware } from '../vehicle/assembly.ts'

export const missions = [
  ['First orbit', 'Reach stable orbit around Terra.', 20],
  ['Far side', 'Enter orbit around Selene after leaving Terra.', 25],
  ['Footprints', 'Collect a sample on Selene.', 35],
  ['Homecoming', 'Recover the crew and a Selene sample on Terra.', 50],
  ['In sync', 'Coast around the same world as another pilot with orbital periods within 1%.', 15],
] as const
export function periodGap(f: Flight | null | undefined, peer: PeerOrbit) {
  if (!f || peer.b.id !== f.b.id) return Infinity
  const local = period(f)
  return Math.abs(local - peer.duration) / Math.min(local, peer.duration)
}

export function fleetMilestone(
  fleet: { sharing: boolean; peers: PeerOrbit[] },
  f: Flight | null | undefined,
) {
  if (fleet.sharing && fleet.peers.some((peer) => periodGap(f, peer) <= 0.01)) return 4
}

export function milestone(event: { type: string }, f: Flight | null | undefined) {
  if (f?.origin !== 2) return
  if (event.type === 'orbit' && f.b.id === 2) return 0
  if (event.type === 'orbit' && f.b.id === 6) return 1
  if (event.type === 'sample' && f.b.id === 6) return 2
  if (event.type === 'landed' && f.b.id === 2 && f.samples.includes(6)) return 3
}
export function tier(s: { career: boolean; lab: { level: number } }) {
  return s.career ? s.lab.level : Infinity
}
export function unlocked(config: Design, level: number) {
  return hardware(config).every((p) => p && p.tier <= level)
}

const key = 'apogee-flight-v1'
export function storeFlight(session: Session, name: string, system?: { id: string }) {
  if (!session.state.f || session.state.f.end) return false
  try {
    localStorage.setItem(localKey(key, system), JSON.stringify({ name, checkpoint: session.snapshot() }))
    return true
  } catch {
    return false
  }
}
export function savedFlight(system?: { id: string }) {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(localKey(key, system)) ?? 'null')
    if (
      !record(data) ||
      typeof data.name !== 'string' ||
      !isCheckpoint(data.checkpoint) ||
      !data.checkpoint.flight
    )
      return
    return { name: data.name, checkpoint: { ...data.checkpoint, flight: data.checkpoint.flight } }
  } catch {}
}

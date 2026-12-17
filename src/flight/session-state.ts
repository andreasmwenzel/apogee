import type { Design } from '../vehicle/parts.ts'
import { bindStructure, restoreMounts } from './structure.ts'
import { stageHardware } from '../vehicle/staging.ts'
import { system, type Body, type Scale } from '../world/system.ts'
import { packFuel, type Walk } from './eva.ts'
import type { Flight } from './sim.ts'

interface SessionData {
  epoch: number
  offset: number
  rotation: boolean
  scale: Scale
  tick: number
  count: number
  pause: boolean
  warp: number
  steer: number
  trim: number
  lift: number
  slide: number
  heave: number
  surge: number
  yaw: number
  bank: number
  pending?: { site: number; config: Design; auto: boolean }
}
export interface SessionState extends SessionData {
  bodies: Body[]
  f: Flight | null
}
// Version 1 saves can predate EVA propellant, translation controls and fitted parachutes.
type ExtraAxes = 'lift' | 'slide' | 'heave' | 'surge'
type Recovery = 'parachute' | 'chutes' | 'podSeparator' | 'chuteDeployed'
type SavedWalk = Omit<Walk, 'propellant' | 'rcs'> & Partial<Pick<Walk, 'propellant' | 'rcs'>>
export interface Checkpoint extends Omit<SessionData, ExtraAxes>, Partial<Pick<SessionData, ExtraAxes>> {
  version: number
  flight:
    | (Omit<Flight, 'b' | 'bodies' | 'transfer' | 'walk' | Recovery> &
        Partial<Pick<Flight, Recovery>> & {
          walk?: SavedWalk
          body: number
          transfer: (Omit<NonNullable<Flight['transfer']>, 'target'> & { target: number }) | null
        })
    | null
}
export interface SessionOptions {
  scale?: Scale
  rotation?: boolean
  offset?: number
  epoch?: number
  checkpoint?: Checkpoint
}

export function restoreFlight(flight: NonNullable<Checkpoint['flight']>, bodies: Body[]): Flight {
  const { body, transfer, walk, ...values } = flight
  const hardware = stageHardware(values.config)
  const legacy = values.parachute == null && !values.fieldTrip
  if (legacy && !hardware.chutes.length)
    hardware.chutes.push({ index: 0, copies: 1, group: 1, offset: 0, deployed: false, open: 0, torn: false })
  if (legacy || !values.chutes) {
    values.chutes = hardware.chutes
    const main = values.chutes.find((p) => p.index === 0)
    if (main)
      Object.assign(main, {
        deployed: values.chuteDeployed ?? !!values.chute,
        torn: !!values.chuteTorn,
        open: values.chute || 0,
        offset: values.chuteOffset ?? main.offset,
      })
  }
  // Older guidance used an automatic entry phase. Resume on the same trajectory.
  if (values.guidance && ['Entry', 'Parachute'].includes(values.guidance)) delete values.guidance
  const restored: Flight = {
    // Flights launched before recovery packs were introduced carried a built-in canopy.
    ...hardware,
    ...values,
    ...(walk && { walk: { ...walk, propellant: packFuel(walk), rcs: walk.rcs ?? false } }),
    parachute: values.parachute ?? (legacy || hardware.parachute),
    podSeparator: values.podSeparator ?? (legacy || hardware.podSeparator),
    chuteDeployed: values.chuteDeployed ?? !!values.chute,
    bodies,
    b: bodies[body],
    transfer: transfer ? { ...transfer, target: bodies[transfer.target] } : null,
  }
  restoreMounts(restored)
  if (!restored.fieldTrip) bindStructure(restored)
  return restored
}

export function createSessionState({
  scale = 1,
  rotation = false,
  offset = 0,
  epoch = 0,
  checkpoint,
}: SessionOptions): SessionState {
  if (checkpoint && checkpoint.version !== 1) throw Error('Unsupported flight snapshot')
  const saved = checkpoint && structuredClone(checkpoint)
  offset = saved?.offset ?? offset
  const bodies = system(saved?.scale ?? scale, saved?.rotation ?? rotation, offset)
  epoch = saved?.epoch ?? epoch
  for (const b of bodies.slice(1)) {
    b.epoch = epoch
    b.phase += b.rate * epoch
  }
  return {
    bodies,
    epoch,
    offset,
    rotation: saved?.rotation ?? rotation,
    scale: saved?.scale ?? scale,
    // Only restore persisted fields. Live bodies and flight references belong to this session.
    tick: saved?.tick ?? 0,
    f: saved?.flight ? restoreFlight(saved.flight, bodies) : null,
    ...(saved?.pending && { pending: saved.pending }),
    count: saved?.count ?? 0,
    pause: saved?.pause ?? false,
    warp: saved?.warp ?? 1,
    steer: saved?.steer ?? 0,
    trim: saved?.trim ?? 0,
    lift: saved?.lift ?? 0,
    slide: saved?.slide ?? 0,
    heave: saved?.heave ?? 0,
    surge: saved?.surge ?? 0,
    yaw: saved?.yaw ?? 0,
    bank: saved?.bank ?? 0,
  }
}

export function snapshot(state: SessionState): Checkpoint {
  const { bodies: _bodies, f, ...rest } = state
  let flight: Checkpoint['flight'] = null
  if (f) {
    const { b, bodies: _system, transfer, ...fields } = f
    flight = {
      ...fields,
      body: b.id,
      transfer: transfer ? { ...transfer, target: transfer.target.id } : null,
    }
  }
  return structuredClone({ ...rest, version: 1, flight })
}

import type { RailTarget } from './debris-rails.ts'
import type { FlightMode, Segment } from './history.ts'
import type { ImpactSettings } from './impact-settings.ts'
import { bindStructure, restoreMounts } from './structure.ts'
import { stageHardware } from '../vehicle/staging.ts'
import { system, type Body } from '../world/system.ts'
import { packFuel, type Walk } from './eva.ts'
import type { Flight } from './sim.ts'

interface SessionData {
  mode?: FlightMode
  impacts?: ImpactSettings
  epoch: number
  offset: number
  tick: number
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
    | (Omit<Flight, 'b' | 'bodies' | 'walk' | Recovery> &
        Partial<Pick<Flight, Recovery>> & {
          walk?: SavedWalk
          body: number
        })
    | null
}
export type Traffic = (
  state: SessionState,
  seconds: number,
) =>
  | {
      physicalLimit?: number
      observers?: RailTarget[]
      warning: string
      resolve: (dt: number) => string | undefined
    }
  | undefined
export interface SessionOptions {
  traffic?: Traffic
  mode?: FlightMode
  record?: (segment: Segment) => void
  externalClock?: boolean
  canAutoExecute?: () => boolean
  offset?: number
  epoch?: number
  checkpoint?: Checkpoint
}

export function restoreFlight(flight: NonNullable<Checkpoint['flight']>, bodies: Body[]): Flight {
  const { body, walk, ...values } = flight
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
  }
  restoreMounts(restored)
  if (!restored.fieldTrip) bindStructure(restored)
  return restored
}

export function createSessionState({
  offset = 0,
  epoch = 0,
  checkpoint,
  mode,
}: SessionOptions): SessionState {
  if (checkpoint && checkpoint.version !== 1) throw Error('Unsupported flight snapshot')
  const saved = checkpoint && structuredClone(checkpoint)
  offset = saved?.offset ?? offset
  const bodies = system(offset)
  epoch = saved?.epoch ?? epoch
  for (const b of bodies.slice(1)) {
    b.epoch = epoch
    b.phase += b.rate * epoch
  }
  return {
    bodies,
    epoch,
    offset,
    // Only restore persisted fields. Live bodies and flight references belong to this session.
    tick: saved?.tick ?? 0,
    mode:
      saved?.impacts || saved?.flight?.impacts
        ? 'debug'
        : saved
          ? (saved.mode ?? 'sandbox')
          : (mode ?? 'sandbox'),
    ...(saved?.impacts && { impacts: saved.impacts }),
    f: saved?.flight ? restoreFlight(saved.flight, bodies) : null,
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
    const { b, bodies: _system, ...fields } = f
    flight = {
      ...fields,
      body: b.id,
    }
  }
  // Earlier version 1 readers require a countdown even for flights already in progress.
  return structuredClone({ ...rest, version: 1, count: 0, flight })
}

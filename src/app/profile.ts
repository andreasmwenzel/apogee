import type { Released } from '../flight/separation.ts'
import type { Companion } from '../cooperative/client.ts'
import type { SharedStatus } from '../cooperative/protocol.ts'
import type { SolarSystem } from '../hosted/api.ts'
import { localKey } from '../app/storage.ts'
import { record, list, finite, integer } from '../validation.ts'
import { planets } from '../world/system.ts'
import { restoreLoose } from '../vehicle/loose.ts'
import { crewMember } from '../crew.ts'
import { laboratory } from '../progress/career.ts'
import { epochs } from '../world/ephemeris.ts'
import { unlocked } from '../progress/program.ts'
import { design, emptyDesign, complete, starter } from '../vehicle/parts.ts'

import type { Design, Part, Slot } from '../vehicle/parts.ts'
import type { SessionState } from '../flight/session-state.ts'
import type { Walk } from '../flight/eva.ts'
import type { MountPreview } from '../vehicle/attachment.ts'
import type { Bay } from '../render/loose-parts.ts'
import type { BayFrame, DragSource, Loose } from '../vehicle/loose.ts'
import type { Rehearsal } from '../vehicle/rehearsal.ts'
import type { OwnedTraffic, Traffic, MapKey } from '../map/sandbox.ts'
import type { Vessel } from '../fleet/registry.ts'
import { emptyFleet, type FleetState } from '../fleet/client.ts'

export interface Draft {
  config: Design
  bayFrame: BayFrame | null
  loose: Loose[]
}
export interface Workshop {
  name: string
  site: number
  config: Design
  offset: number
  past?: Draft[]
  future?: Draft[]
}
export interface EvaMenu {
  id: string
  x: number
  y: number
  walk: Walk
  inspect?: boolean
}
type WorkshopView = 'build' | 'pad'
export function canDevelop(s: Pick<AppState, 'system' | 'career'>) {
  return !!s.system?.developerMode && !!s.system.isDeveloper && !s.career
}

export interface AppState extends Draft, Pick<SessionState, 'f' | 'bodies' | 'warp' | 'pause'> {
  name: string
  site: number
  view: WorkshopView | 'map'
  workshopView: WorkshopView
  offset: number
  // Seconds the system clock has turned since the session epoch.
  groundTime: number
  // System time in seconds.
  clock: number
  grid: boolean
  showTraffic: boolean
  showDebris?: boolean
  mapDebris?: Released[]
  blueprints: { name: string; config: Design }[]
  camera: {
    azimuth: number
    tilt: number
    zoom: number
    follow?: number
    minTilt?: number
    maxTilt?: number
    shipZoom?: number
    bayFocus?: { x: number; y: number }
  }
  category: Slot
  symmetry: 1 | 2 | 4
  angleSnap: 15 | 5 | 0
  search: string
  past: Draft[]
  future: Draft[]
  selected: number
  zoom: number
  explorer: string
  sound: boolean
  best: number
  orbits: number[]
  medals: number[]
  science: number
  lab: ReturnType<typeof laboratory>
  career: boolean
  system?: Pick<
    SolarSystem,
    'id' | 'name' | 'pilot' | 'primaryColor' | 'theme' | 'hosting' | 'developerMode' | 'isDeveloper'
  >
  showStages?: boolean
  clean?: boolean
  details?: boolean
  debug?: boolean
  breakup?: number
  conditions?: boolean
  controls?: boolean
  lightPanel?: boolean
  editingNode?: boolean
  mapFrom?: string
  mapMode: string
  objectId?: string | null
  following: MapKey | null
  minimap?: boolean
  worldData?: boolean
  shared?: SharedStatus
  companions?: Companion[]
  fleet: FleetState
  traffic: Traffic[]
  owned: OwnedTraffic[]
  hangarFlights: Vessel[]
  dragSource?: DragSource | null
  dragPart?: Part | null
  mountPreview?: MountPreview
  floating?: Loose | null
  bay?: Bay
  partMenu?: { key: string; point?: { x: number; y: number } }
  evaMenu?: EvaMenu
  trial?: Rehearsal | { warning: string } | null
}

interface StorageAccess {
  getItem(key: string): string | null | undefined
  setItem?(key: string, value: string): void
}

function numbers(value: unknown): number[] {
  return list(value) ? value.filter(finite) : []
}
function readProfile(storage: StorageAccess | undefined, key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? 'null')
    if (record(value)) return value
  } catch {}
  return {}
}

// Keep the other mode's saved draft intact. Validate drafts on selection so
// loading one vehicle cannot strip hardware from another.
export function loadProfile(
  storage: StorageAccess | undefined,
  params = new URLSearchParams(),
  system?: SolarSystem,
  synced?: string,
) {
  const key = localKey('apogee-v1', system)
  const saved = readProfile(storage, key)
  if (synced) {
    const work = readProfile({ getItem: () => synced }, key)
    saved.workshops = work.workshops
    saved.blueprints = work.blueprints
  }
  const mode = system?.mode ?? params.get('mode')
  const career =
    mode === 'career' || (mode !== 'sandbox' && mode !== 'campaign' && (!saved.lab || saved.career === true))
  const lab = laboratory(saved.lab)
  const workshops: Record<string, unknown> = record(saved.workshops)
    ? saved.workshops
    : {
        sandbox: { name: saved.name, config: saved.config, site: saved.site },
      }
  function loadWorkshop(career: boolean) {
    const value = workshops[career ? 'career' : 'sandbox']
    const draft = record(value) ? value : {}
    const frame = draft.bayFrame
    let config = record(draft.config) ? design(draft.config) : null
    if (
      config &&
      !draft.manual &&
      draft.name === (career ? 'Finch I' : 'Kestrel I') &&
      JSON.stringify(config) === JSON.stringify(design(career ? starter : {}))
    )
      config = null
    const vehicle =
      config && (synced || !career || unlocked(config, lab.level))
        ? config
        : emptyDesign(system?.primaryColor)
    const workshopView: WorkshopView =
      draft.location === 'build' || draft.location === 'pad'
        ? draft.location
        : complete(vehicle)
          ? 'pad'
          : 'build'
    return {
      config: vehicle,
      workshopView,
      bayFrame:
        record(frame) && typeof frame.height === 'number' && frame.height > 0 && frame.height < 400
          ? {
              height: frame.height,
              top: finite(frame.top) && Math.abs(frame.top) < 400 ? frame.top : frame.height / 2,
              x: finite(frame.x) && Math.abs(frame.x) < 400 ? frame.x : 0,
              z: finite(frame.z) && Math.abs(frame.z) < 400 ? frame.z : 0,
            }
          : null,
      loose: restoreLoose(draft.loose, career && !synced ? lab.level : Infinity),
      site: integer(draft.site) && planets[draft.site] ? draft.site : 2,
      name: (config && typeof draft.name === 'string' && draft.name) || 'Untitled',
    }
  }
  const initial = loadWorkshop(career)
  const blueprints: AppState['blueprints'] = []
  if (list(saved.blueprints)) {
    for (const item of saved.blueprints) {
      if (record(item) && typeof item.name === 'string' && record(item.config)) {
        blueprints.push({ name: item.name, config: design(item.config) })
      }
    }
  }
  const s: AppState = {
    view: initial.workshopView,
    offset: system ? 0 : finite(saved.offset) ? saved.offset : epochs.dawn,
    groundTime: 0,
    clock: 0,
    grid: false,
    showTraffic: true,
    ...initial,
    blueprints,
    camera: { azimuth: 0, tilt: 0, zoom: 1 },
    category: 'pod',
    symmetry: 1,
    angleSnap: 15,
    search: '',
    past: [],
    future: [],
    selected: initial.site,
    zoom: 1,
    explorer: crewMember(saved.explorer).id,
    sound: saved.sound !== false,
    best: finite(saved.best) ? saved.best : 0,
    orbits: numbers(saved.orbits),
    medals: numbers(saved.medals),
    science: finite(saved.science) ? saved.science : 0,
    lab,
    career,
    system,
    f: null,
    bodies: [],
    warp: 1,
    pause: false,
    following: null,
    mapMode: 'system',
    fleet: emptyFleet(),
    traffic: [],
    owned: [],
    hangarFlights: [],
  }
  const update = (workshop?: Workshop | null) => {
    const { career } = s
    const { config, name, site, offset } = workshop ?? s
    workshops[career ? 'career' : 'sandbox'] = {
      config,
      loose: s.loose,
      bayFrame: s.bayFrame,
      location: s.workshopView,
      name,
      site,
      manual: true,
    }
    return { config, name, site, offset }
  }
  function serialize(workshop?: Workshop | null) {
    update(workshop)
    return JSON.stringify({ workshops, blueprints: s.blueprints })
  }
  const save = (workshop?: Workshop | null) => {
    const { sound, best, orbits, medals, science, career } = s
    const { config, name, site, offset } = update(workshop)
    try {
      storage?.setItem?.(
        key,
        JSON.stringify({
          config,
          name,
          blueprints: s.blueprints,
          offset,
          explorer: s.explorer,
          sound,
          site,
          best,
          orbits,
          medals,
          science,
          lab,
          workshops,
          career,
        }),
      )
    } catch {}
  }
  return { state: s, loadWorkshop, save, serialize }
}

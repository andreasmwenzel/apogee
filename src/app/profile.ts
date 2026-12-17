import type { SolarSystem } from '../hosted/api.ts'
import { localKey } from '../app/storage.ts'
import { record, list, finite, integer } from '../validation.ts'
import { planets } from '../world/system.ts'
import { restoreLoose } from '../vehicle/loose.ts'
import { crewMember } from '../crew.ts'
import { laboratory } from '../progress/career.ts'
import { flightModes } from '../flight/coach.ts'
import { epochs } from '../world/ephemeris.ts'
import { unlocked } from '../progress/program.ts'
import { design, emptyDesign, complete, starter } from '../vehicle/parts.ts'

import type { Design, Part, Slot } from '../vehicle/parts.ts'
import type { Scale } from '../world/system.ts'
import type { SessionState } from '../flight/session-state.ts'
import type { Walk } from '../flight/eva.ts'
import type { Bay } from '../render/loose-parts.ts'
import type { DragSource, Loose } from '../vehicle/loose.ts'
import type { Rehearsal } from '../vehicle/rehearsal.ts'
import type { OwnedTraffic, Traffic, MapKey } from '../map/sandbox.ts'
import type { Vessel } from '../fleet/registry.ts'
import { emptyFleet, type FleetState } from '../fleet/client.ts'

export interface Draft {
  config: Design
  bayFrame: { height: number; dx: number; dy: number } | null
  loose: Loose[]
}
export interface Workshop {
  name: string
  site: number
  config: Design
  scale: Scale
  rotation: boolean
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
export interface AppState extends Draft, Pick<SessionState, 'f' | 'bodies' | 'warp' | 'pause'> {
  name: string
  site: number
  view: WorkshopView | 'map'
  workshopView: WorkshopView
  scale: Scale
  rotation: boolean
  offset: number
  previewTime: number
  previewRate: number
  lastRate?: number
  grid: boolean
  showTraffic: boolean
  blueprints: { name: string; config: Design; pilot: string }[]
  camera: {
    azimuth: number
    tilt: number
    zoom: number
    follow?: number
    minTilt?: number
    maxTilt?: number
    shipZoom?: number
  }
  category: Slot
  symmetry: 1 | 2 | 4
  search: string
  past: Draft[]
  future: Draft[]
  selected: number
  zoom: number
  pilot: string
  explorer: string
  sound: boolean
  best: number
  orbits: number[]
  medals: number[]
  science: number
  lab: ReturnType<typeof laboratory>
  career: boolean
  system?: Pick<SolarSystem, 'id' | 'name' | 'pilot' | 'primaryColor' | 'theme'>
  showStages?: boolean
  clean?: boolean
  details?: boolean
  debug?: boolean
  breakup?: number
  conditions?: boolean
  controls?: boolean
  director?: boolean
  lightPanel?: boolean
  editingNode?: boolean
  mapFrom?: string
  mapMode: string
  objectId?: string | null
  following: MapKey | null
  minimap?: boolean
  worldData?: boolean
  fleet: FleetState
  traffic: Traffic[]
  owned: OwnedTraffic[]
  hangarFlights: Vessel[]
  dragSource?: DragSource | null
  dragPart?: Part | null
  floating?: Loose | null
  bay?: Bay
  partMenu?: string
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
function pilot(value: unknown) {
  return typeof value === 'string' && Object.hasOwn(flightModes, value) ? value : 'manual'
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
) {
  const key = localKey('apogee-v1', system)
  const saved = readProfile(storage, key)
  const scales: Scale[] = [0.65, 1, 1.25, 'full']
  const inviteScale = scales.find((scale) => String(scale) === params.get('scale'))
  const mode = system?.mode ?? params.get('mode')
  const career =
    mode === 'career' || (mode !== 'sandbox' && mode !== 'campaign' && (!saved.lab || saved.career === true))
  const lab = laboratory(saved.lab)
  const workshops: Record<string, unknown> = record(saved.workshops)
    ? saved.workshops
    : {
        sandbox: { name: saved.name, config: saved.config, site: saved.site },
      }
  // Older profiles shared one pilot setting. Keep it on each existing draft
  // before a change in one mode can overwrite the other mode's fallback.
  for (const mode of ['career', 'sandbox']) {
    const draft = workshops[mode]
    if (record(draft) && draft.pilot === undefined) draft.pilot = saved.pilot
  }
  function loadWorkshop(career: boolean) {
    const value = workshops[career ? 'career' : 'sandbox']
    // A profile from before separate workshops can have a pilot but no draft.
    const draft = record(value) ? value : { pilot: saved.workshops ? undefined : saved.pilot }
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
      config && (!career || unlocked(config, lab.level)) ? config : emptyDesign(system?.primaryColor)
    const workshopView: WorkshopView =
      draft.location === 'build' || draft.location === 'pad'
        ? draft.location
        : complete(vehicle)
          ? 'pad'
          : 'build'
    return {
      config: vehicle,
      workshopView,
      pilot: pilot(draft.pilot),
      bayFrame:
        record(frame) && typeof frame.height === 'number' && frame.height > 0 && frame.height < 400
          ? {
              height: frame.height,
              dx: typeof frame.dx === 'number' && Math.abs(frame.dx) <= 1 ? frame.dx : 0,
              dy: typeof frame.dy === 'number' && Math.abs(frame.dy) <= 1 ? frame.dy : 0,
            }
          : null,
      loose: restoreLoose(draft.loose, career ? lab.level : Infinity),
      site: integer(draft.site) && planets[draft.site] ? draft.site : 2,
      name: (config && typeof draft.name === 'string' && draft.name) || 'Untitled',
    }
  }
  const initial = loadWorkshop(career)
  const blueprints: AppState['blueprints'] = []
  if (list(saved.blueprints)) {
    for (const item of saved.blueprints) {
      if (record(item) && typeof item.name === 'string' && record(item.config)) {
        blueprints.push({ name: item.name, config: design(item.config), pilot: pilot(item.pilot) })
      }
    }
  }
  const s: AppState = {
    view: initial.workshopView,
    scale:
      system?.scale ??
      inviteScale ??
      (career && !workshops.career ? 1 : scales.find((scale) => scale === saved.scale)) ??
      1,
    rotation: system?.rotation ?? saved.rotation !== false,
    offset: system ? 0 : finite(saved.offset) ? saved.offset : epochs.dawn,
    previewTime: 0,
    previewRate: 1,
    grid: false,
    showTraffic: true,
    ...initial,
    blueprints,
    camera: { azimuth: 0, tilt: 0, zoom: 1 },
    category: 'pod',
    symmetry: 1,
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
  const save = (workshop?: Workshop | null) => {
    const { pilot, sound, best, orbits, medals, science, career } = s
    const { config, name, site, scale, rotation, offset } = workshop ?? s
    workshops[career ? 'career' : 'sandbox'] = {
      config,
      loose: s.loose,
      bayFrame: s.bayFrame,
      location: s.workshopView,
      pilot,
      name,
      site,
      manual: true,
    }
    try {
      storage?.setItem?.(
        key,
        JSON.stringify({
          config,
          name,
          pilot,
          scale,
          rotation,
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
  return { state: s, loadWorkshop, save }
}

import { restoreLoose } from '../vehicle/loose.js'
import { crewMember } from '../crew.js'
import { laboratory } from '../progress/career.js'
import { flightModes } from '../flight/coach.js'
import { epochs } from '../world/ephemeris.js'
import { unlocked } from '../progress/program.js'
import { design, emptyDesign, complete, starter } from '../vehicle/parts.js'

// Workshop drafts live separately from per-vessel checkpoints. A flight can
// temporarily override the vehicle and world shown to the player.
export function loadProfile(storage, params = new URLSearchParams()) {
  let saved = {}
  try {
    saved = JSON.parse(storage?.getItem('apogee-v1')) || {}
  } catch {}
  const inviteScale = [0.65, 1, 1.25, 'full'].find((scale) => String(scale) === params.get('scale'))
  const mode = params.get('mode')
  const career =
    mode === 'career' || (!['sandbox', 'campaign'].includes(mode) && (saved.lab ? saved.career : true))
  const lab = laboratory(saved.lab)
  const workshops = saved.workshops ?? {
    sandbox: { name: saved.name, config: saved.config, site: saved.site },
  }
  function loadWorkshop(career) {
    const draft = workshops[career ? 'career' : 'sandbox']
    const frame = draft?.bayFrame
    let config = draft?.config && design(draft.config)
    // Retire the automatically saved stock vehicles from older builds. Custom builds,
    // saved blueprints and mission checkpoints are independent of this migration.
    if (
      config &&
      !draft.manual &&
      draft.name === (career ? 'Finch I' : 'Kestrel I') &&
      JSON.stringify(config) === JSON.stringify(design(career ? starter : {}))
    )
      config = null
    return {
      config: config && (!career || unlocked(config, lab.level)) ? config : emptyDesign(),
      bayFrame:
        Number.isFinite(frame?.height) && frame.height > 0 && frame.height < 400
          ? {
              height: frame.height,
              dx: Math.abs(frame.dx) <= 1 ? Number(frame.dx) : 0,
              dy: Math.abs(frame.dy) <= 1 ? Number(frame.dy) : 0,
            }
          : null,
      loose: restoreLoose(draft?.loose, career ? lab.level : Infinity),
      site: draft?.site ?? 2,
      name: (config && draft?.name) || 'Untitled',
    }
  }
  const initial = loadWorkshop(career)
  const s = {
    view: complete(initial.config) ? 'pad' : 'build',
    scale: inviteScale ?? (career && !workshops.career ? 1 : saved.scale) ?? 1,
    rotation: saved.rotation ?? true,
    offset: saved.offset ?? epochs.dawn,
    previewTime: 0,
    previewRate: 1,
    grid: false,
    showTraffic: true,
    ...initial,
    blueprints: (Array.isArray(saved.blueprints) ? saved.blueprints : [])
      .filter((v) => v && typeof v.name === 'string' && v.config)
      .map((v) => ({ ...v, config: design(v.config) })),

    camera: { azimuth: 0, tilt: 0, zoom: 1 },
    category: 'pod',
    symmetry: 1,
    search: '',
    past: [],
    future: [],
    selected: initial.site,
    zoom: 1,
    // Older saves wrote the default autopilot flag even if the pilot never chose it.
    pilot: Object.hasOwn(flightModes, saved.pilot) ? saved.pilot : 'manual',
    explorer: crewMember(saved.explorer).id,
    sound: saved.sound ?? true,
    best: saved.best || 0,
    orbits: saved.orbits || [],
    medals: saved.medals || [],
    science: saved.science || 0,
    lab,
    career,
  }
  const save = (workshop) => {
    const { pilot, sound, best, orbits, medals, science, career } = s
    const { config, name, site, scale, rotation, offset } = workshop ?? s
    workshops[career ? 'career' : 'sandbox'] = {
      config,
      loose: s.loose,
      bayFrame: s.bayFrame,
      name,
      site,
      manual: true,
    }
    try {
      storage?.setItem(
        'apogee-v1',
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

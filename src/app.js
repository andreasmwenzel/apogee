import { spine, place, quickPoint, drop } from './vehicle/assembly.js'
import { tankLevels, canExchange, rendezvousPlans, separation } from './fleet/rendezvous.js'
import { registry, replaySnapshot } from './fleet/registry.js'
import { beginTest, surveyed, credit as creditScience, laboratory, unlock, research } from './progress/career.js'
import { Research, TestReport } from './ui/research.jsx'
import { Tracking } from './ui/tracking.jsx'
import { campaign } from './campaign/index.js'
import { trackAscent, impactAdvice, flightModes } from './flight/coach.js'
import { connectFleet } from './fleet/fleet.js'
import { createSound } from './app/sound.js'
import { createTraffic, mapObjects } from './map/sandbox.js'
import { mapTime, localVector, sunlight, epochs } from './world/ephemeris.js'
import { canPlan } from './flight/maneuvers.js'
import { planRoute } from './flight/routes.js'
import { surfaceMotion } from './flight/rotation.js'
import '@fontsource-variable/orbitron'
import '@fontsource-variable/inter-tight'
import '@fontsource/space-mono/400.css'
import './styles/style.css'
import './styles/cockpit.css'
import './styles/observatory.css'
import './styles/simulator.css'
import './styles/launchpad.css'
import './styles/assembly.css'
import { render as mount, h as element } from 'preact'
import { Assembly, Pad } from './ui/hangar.jsx'
import { FlightPlan } from './ui/plan.jsx'
import { rehearse } from './vehicle/rehearsal.js'
import { Flight, Diagnostics } from './ui/flight.jsx'
import { Chart } from './ui/map.jsx'
import { navball } from './ui/navball.js'
import { missions, fleetMilestone, milestone, savedFlight, storeFlight, tier, unlocked } from './progress/program.js'
import { createSession } from './flight/session.js'
import { design, available, emptyDesign, complete, starter } from './vehicle/parts.js'
import { bindControls } from './app/controls.js'
import {
  Users,
  Satellite,
  ClipboardList,
  Rocket,
  Orbit,
  Boxes,
  Volume2,
  VolumeX,
  Settings,
  CircleHelp,
  X,
  Flame,
  Gauge,
  Timer,
  MoveUp,
} from 'lucide'
import { clamp, stats, measure, planTransfer } from './flight/sim.js'
import { draw, resize, chart, view } from './render/scene.js'
import { num, time, dist } from './ui/components.jsx'
const $ = (q) => document.querySelector(q)
const hud = $('#hud'),
  modal = $('dialog'),
  notice = $('#notice')
const icon = (i, n = 20) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${i
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([a, v]) => a + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')}</svg>`
const button = (action, label, content, cls = '', disabled = false) =>
  `<button type="button" data-do="${action}" aria-label="${label}" title="${label}" class="${cls}" ${disabled ? 'disabled' : ''}>${content}</button>`
const ui = (a, i, l, c = '') => button(a, l, icon(i), c)
const escapeText = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const row = (i, label, value, unit = '') =>
  `<div class="row">${icon(i, 17)}${label}<b>${value} <small>${unit}</small></b></div>`
let saved = {}
try {
  saved = JSON.parse(localStorage.getItem('apogee-v1')) || {}
} catch {}
const inviteScale = [0.65, 1, 1.25, 'full'].find(
  (scale) => String(scale) === new URLSearchParams(location.search).get('scale'),
)
const mode = new URLSearchParams(location.search).get('mode')
const career =
  mode === 'career' || (!['sandbox', 'campaign'].includes(mode) && (saved.lab ? saved.career : true))
const lab = laboratory(saved.lab)
const workshops = saved.workshops ?? { sandbox: { name: saved.name, config: saved.config, site: saved.site } }
function loadWorkshop(career) {
  const draft = workshops[career ? 'career' : 'sandbox']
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
  get following() {
    return chart.following
  },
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
  sound: saved.sound ?? true,
  best: saved.best || 0,
  orbits: saved.orbits || [],
  medals: saved.medals || [],
  science: saved.science || 0,
  lab,
  career,
}
let session, workshop
for (const k of ['f', 'bodies', 'warp', 'count', 'pause'])
  Object.defineProperty(s, k, { get: () => session.state[k] })
const send = (type, value) => session.dispatch({ type, value })
const save = () => {
  const { config, name, pilot, scale, rotation, sound, site, best, orbits, medals, science, career } = {
    ...s,
    ...workshop,
  }
  workshops[career ? 'career' : 'sandbox'] = { config, name, site, manual: true }
  try {
    localStorage.setItem(
      'apogee-v1',
      JSON.stringify({
        config,
        name,
        pilot,
        scale,
        rotation,
        blueprints: s.blueprints,
        offset: s.offset,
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
let sound, noticeTimer
function audio() {
  if (s.sound && window.AudioContext) sound ??= createSound()
  sound?.enable(s.sound)
}
function notify(t) {
  notice.textContent = t
  notice.classList.add('show')
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => notice.classList.remove('show'), 3000)
}
function header() {
  $('nav').innerHTML = [
    ['pad', Rocket, s.f ? 'Flight' : 'Launchpad'],
    ['build', Boxes, 'Assembly'],
    ['map', Orbit, 'System Map'],
  ]
    .map(([id, i, title]) =>
      button(
        id,
        title,
        icon(i, 17) + '<span>' + title + '</span>',
        s.view === id ? 'selected' : '',
        s.count || (id === 'build' && !!s.f),
      ),
    )
    .join('')
  const lobby = s.view === 'pad' && !s.f && !s.count
  $('aside').innerHTML =
    (!s.count
      ? button(
          'tracking',
          'Fleet · F · Switch ships with [ and ]',
          icon(Satellite, 18) + '<span>Fleet</span>',
          'trackingLink',
        )
      : '') +
    (lobby ? button('room', 'Multiplayer', icon(Users, 17) + '<span></span>', 'roomLink') : '') +
    ui('program', ClipboardList, 'Mission control') +
    ui('settings', Settings, 'Settings')
  roomStatus()
}
function roomStatus() {
  const { status, callsign, count, room } = s.fleet
  const params = new URLSearchParams(location.search)
  if (
    location.protocol !== 'file:' &&
    room &&
    params.has('scale') &&
    params.get('scale') !== String(s.scale)
  ) {
    history.replaceState(null, '', inviteURL(room))
  }
  const online = status === 'online'
  const label = online ? count + ' online' : status === 'offline' ? 'Offline' : 'Connecting'
  const link = $('.roomLink')
  if (link) {
    link.dataset.status = status
    link.querySelector('span').textContent = label
  }
  if (modal.open && modal.dataset.kind === 'room') {
    $('#roomStatus').textContent = online ? callsign + ' · ' + label + ' · ' + room : label
  }
}
function inviteURL(room) {
  const url = new URL(location.pathname, location.href)
  url.search = new URLSearchParams({
    room,
    scale: s.scale,
    mode: document.body.classList.contains('expedition') ? 'campaign' : s.career ? 'career' : 'sandbox',
  })
  return url.href
}
function flightRoom() {
  const room = s.fleet.room
  const offline = location.protocol === 'file:'
  dialog(
    'Multiplayer',
    `
    <p id="roomStatus"></p>
    <p>Open the System Map to follow other pilots in green. Your ship appears in a stable orbit with the engines off. Each pilot controls their own clock.</p>
    <p>Earn 15 science together. Match orbital periods within 1% around the same world. Try the same target altitude in Flight plan.</p>
    ${
      offline
        ? '<p>Open Apogee through the game server to fly with friends. This offline copy works solo.</p>'
        : `<h3>Invite a pilot</h3>
      <p>Anyone with this link can join your room at the same planet scale.</p>
      <input readonly aria-label="Invite link" value="${room ? escapeText(inviteURL(room)) : ''}">
      ${button('copyInvite', 'Copy invite link', 'Copy invite link', 'primary wide', !room)}
      <h3>Switch rooms</h3>
      <form><input required aria-label="Room code" placeholder="Enter a room code" maxlength="32" pattern="[a-zA-Z0-9_\\-]+" title="Use letters, digits, hyphens or underscores">
        <button class="soft">Join</button></form>
      <div class="choices">${button('newRoom', 'Create room', 'Create room')}${button('publicRoom', 'Join public room', 'Public room', '', room === 'public')}</div>`
    }
    `,
    'room',
  )
  roomStatus()
  if (offline) return
  modal.querySelector('form').onsubmit = (event) => {
    event.preventDefault()
    joinRoom(modal.querySelector('form input').value)
  }
}
function joinRoom(room) {
  if (!tickFleet.join(room)) return
  history.replaceState(null, '', inviteURL(room))
  flightRoom()
}
async function copyInvite() {
  const field = modal.querySelector('input')
  const button = modal.querySelector('[data-do="copyInvite"]')
  try {
    await navigator.clipboard.writeText(field.value)
    button.textContent = 'Link copied'
  } catch {
    field.select()
    button.textContent = 'Copy the selected link'
  }
}
function dialog(title, html, kind = '') {
  modal.dataset.kind = kind
  modal.innerHTML = '<div class="title"><h2>' + title + '</h2>' + ui('close', X, 'Close') + '</div>' + html
  modal.showModal()
}
function program() {
  const data = savedFlight()
  const flight = data?.checkpoint.flight
  dialog(
    'Mission control',
    `
   <div class="choices">${button('career', 'Career', 'Career', s.career ? 'on' : '', !!s.f || !!s.count)}${button('sandbox', 'Sandbox', 'Sandbox', !s.career ? 'on' : '', !!s.f || !!s.count)}</div>
   ${
     s.career
       ? '<div id="research"></div>'
       : `<p>Sandbox · All ${available().length} parts available · ${s.science} science</p>
   <div class="objectives">${missions.map(([title, description, reward], i) => `<div class="${s.medals.includes(i) ? 'done' : ''}"><b>${s.medals.includes(i) ? '✓' : String(i + 1).padStart(2, '0')}</b><span><strong>${title}</strong><small>${description}</small></span><b>+${reward}</b></div>`).join('')}</div>`
   }
   ${button('tracking', 'Fleet · F · Switch ships with [ and ]', 'Tracking station · ' + vessels.entries.length + ' flights', 'soft wide', !!s.count)}
   <h3>Flight checkpoint</h3>
   <p>${flight ? escapeText(data.name) + ' · ' + s.bodies[flight.body].name + ' · T+ ' + time(flight.t) : 'No checkpoint yet. Save during flight or at touchdown.'}</p>
   <div class="choices">${button('saveFlight', 'Save flight', flight ? 'Overwrite save' : 'Save flight', '', !s.f || !!s.f.end)}${button('loadFlight', 'Load flight', 'Load flight', '', !flight || !!s.count)}</div>
   ${button('close', 'Back', 'Back', 'primary wide')}`,
    'program',
  )
  if (s.career) mount(element(Research, { s }), $('#research'))
  modal.scrollTop = 0
}
function settings() {
  dialog(
    'Simulation settings',
    `<div class="choices preferences">${button('help', 'Flight guide', icon(CircleHelp, 16) + ' Guide')}${button('sound', 'Toggle sound', icon(s.sound ? Volume2 : VolumeX, 16) + (s.sound ? ' Sound on' : ' Sound off'))}${button('debug', 'Toggle debug panel', icon(Gauge, 16) + ' Debug · F3', s.debug ? 'on' : '')}</div><h3>Planet scale</h3><p>Terra · ${dist(s.bodies[2].R)} radius · ${num(s.bodies[2].gravity / 9.80665, 2)} g. ${s.career ? 'Career is balanced for Standard. Large and Full size can put research goals beyond early hardware.' : 'Full size uses Earth dimensions and needs a high delta-v design.'}</p>
  <div class="choices">${[0.65, 1, 1.25].map((a, i) => button('scale-' + a, 'Scale ' + a, ['Small', 'Standard', 'Large'][i] + '<small>' + a + '×</small>', s.scale === a ? 'on' : '', !!s.f || !!s.count)).join('')}</div>
  ${button('scale-full', 'Full size', 'Full size · 6,371 km', 'soft wide ' + (s.scale === 'full' ? 'on' : ''), !!s.f || !!s.count)}
  ${s.f || s.count ? '<p>Return to the launchpad to change scale.</p>' : ''}
  ${button('room', 'Multiplayer', 'Multiplayer', 'soft wide')}
  <h3>Planet rotation</h3><p>Rotating surfaces carry the launch vehicle and the local atmosphere. The speed display switches to orbital velocity above the atmosphere.</p>
  <div class="choices">${button('rotateOn', 'Rotating', 'Rotating', s.rotation ? 'on' : '', !!s.f || !!s.count)}${button('rotateOff', 'Static', 'Static', s.rotation ? '' : 'on', !!s.f || !!s.count)}</div>
  <h3>Flight control</h3>
  <div class="choices">${Object.entries(flightModes)
    .map(([key, label]) => button(key, label, label, s.pilot === key ? 'on' : '', !!s.count))
    .join('')}</div>
  ${button('close', 'Done', 'Done', 'primary wide')}`,
    'settings',
  )
}
function guide() {
  dialog(
    'Flight guide',
    `<p>Build a vehicle in Assembly, then launch from Terra or choose another surface on the system map. A liftoff thrust-to-weight ratio above 1 clears the pad.</p>
  <h3>Research</h3><p>Career starts with sounding rockets. The clipboard shows research goals and the hardware in each tier. A flight can return useful data even if it crashes. The vertical test in Flight plan uses full throttle and stages at burnout.</p>
  <h3>Terra</h3><p>Explore from the spaceport or a landed capsule. Use WASD, the arrows or the walk controls. The map shows your position in white, camp in amber and survey sites in green. Press E or use the field tool within 4 m. Board within 5 m of the capsule.</p>
  <h3>Assembly</h3><p>Drag parts onto the glowing attachment points. Drop between sections to insert or over a matching part to swap. Tanks feed the engine directly below their stack. Side tanks have their own engine mounts. Press X to change symmetry. Drag empty space to rotate, or drag a fitted part to the catalog to remove it.</p>
  <h3>Navigation ball</h3><p>The gold reticle marks the nose. Blue faces space and brown faces the ground. Green marks your direction of motion, pink its opposite. Use Prograde to accelerate or Retrograde to brake. Switch to Free for hand flying.</p>
  <h3>Flight control</h3><p>Manual leaves steering, staging and burns to you. Coached adds pitch and timing cues for a Terra ascent. Orbit assist flies the ascent. Open Flight director in the cockpit for optional automated maneuvers.</p>
  <h3>Reach orbit</h3><p>Orbit assist controls steering, throttle and staging. It cuts thrust when the high point (apoapsis) reaches the target. The countdown shows when the engines will restart. Burning east raises the low point (periapsis) above the atmosphere. Assist then cuts thrust and releases control. Suborbital means your current path intersects the surface. The apoapsis estimate assumes you cut thrust and coast without drag. In manual flight, climb straight up, then pitch gradually toward 90°. Raise your apoapsis above the atmosphere, coast to the top and burn horizontally until your periapsis also clears it.</p>
  <div class="keys">${[
    ['Space', 'Launch / separate stage'],
    ['A D', 'Pitch left / right'],
    ['W S', 'Throttle up / down'],
    ['Q E', 'Turn heading left / right'],
    ['J L', 'Roll left / right'],
    ['+ −', 'Zoom in / out'],
    ['0', 'Reset camera'],
    ['H', 'Hide or show flight instruments'],
    ['F3', 'Toggle debug panel'],
    ['V', 'Flight telemetry'],
    ['X Z', 'Cut / full thrust'],
    ['M', 'System map'],
    ['P', 'Pause / resume'],
    ['T', 'Cycle time warp'],
  ]
    .map(([k, l]) => '<div><kbd>' + k + '</kbd>' + l + '</div>')
    .join('')}</div>
  <h3>Sunlight and rotation</h3><p>Choose the launch time above Meridian. In System Map, use Locate launch site and 300× to watch Terra turn. Preview time resets when you leave. In flight the map follows mission time. Select Sunlit or Eclipse by the clock to see the next transition. In orbit, Show ground track draws one coast around the planet as a gold dotted line. The grid button hides both the grid and the ground track.</p>
  <h3>Maneuver nodes</h3><p>In a stable orbit, press M and click the cyan path or select Add maneuver. Drag the gold diamond to change the time, or choose Ap or Pe. Prograde speeds you up, normal tilts the orbital plane and radial out pushes away from the planet. Enter negative values to reverse direction. Circularize calculates the burn for a circular orbit at the node. The dashed gold path predicts the result up to impact or escape, ignoring drag and other bodies. Add next burn queues up to six maneuvers. Each new timer starts after the previous burn. Warp &amp; burn resumes flight and spends fuel at each marker. Cancel burn stops guidance and keeps the plan.</p>
  <h3>Land and return</h3><p>Open Mission control to save a checkpoint. In low Selene orbit choose Land on Selene. Landing guidance cancels horizontal velocity and brakes with the remaining propellant. On the surface, take a spacewalk, use WASD to explore, sample and board. Relaunch with orbit assist. Return to Terra from a low equatorial orbit, then the capsule separates automatically for entry and opens a parachute. Recover the flight to return to the pad.</p>
  <h3>Manual landing</h3><p>Deploy gear to see radar altitude and surface speed. Touch down upright at less than 8 m/s. For a manual Terra return, lower periapsis into the atmosphere, cut thrust and choose Arm recovery during descent. The capsule will separate automatically. Avoid shallow skips and steep entries.</p>
  <h3>Fleet · F</h3><p>Launch another craft from Fleet. Switch ships with [ or ]. Unattended ships coast and guided transfers continue. Switching cancels armed maneuver burns. Select two ships orbiting the same body to plan a rendezvous.</p>
  <h3>Mission control</h3><p>The clipboard opens objectives, research and the local flight checkpoint. Career research uses flight data and Terra surveys. Sandbox has a separate workshop with all parts available. Full size needs substantially more fuel.</p>
  <h3>Docking and other planets</h3><p>From a low equatorial Terra orbit select Dock at Meridian to rendezvous with the depot. Transfer propellant before undocking. To travel farther, select another planet from the map menu and review its departure window and fuel requirements.</p>
  <h3>Visit a moon</h3><p>Once in a low prograde orbit, choose Explore moons, select a destination and begin a guided transfer. Your ship spends fuel on departure and capture.</p><p>Time warp reaches 25× under power and 5,000× while coasting in space. Drag to orbit the vehicle. Press 0 to reset the view. On the map, select a world or vehicle to follow it. Double-click to frame it closely. Backspace returns to your ship. Pan or press Following to release the camera. Traffic hides or shows other objects. Drag or press the arrow keys to rotate the map in 3D. Hold Shift to pan. Middle-drag and two-finger drag also pan. Scroll or pinch to zoom. The compass returns to a top-down view. Worlds and their orbits share one scale. Hollow markers locate tiny worlds. Point at a marker and scroll in to follow it. Use the sun icon to look toward Sol. Guided transfers require a low prograde orbit in the planetary plane.</p>
  <h3>Flight records</h3><p>Highest altitude &nbsp; ${dist(s.best)}<br>Worlds orbited &nbsp; ${s.orbits.map((id) => s.bodies[id].name).join(', ') || 'None yet'}</p>
  ${button('close', 'Got it', 'Got it', 'primary wide')}`,
  )
}
function finish() {
  const f = s.f
  const speed = surfaceMotion(f, measure(f)).v
  const advice = {
    Impact:
      impactAdvice(f) ??
      (f.peak < 500
        ? 'Check liftoff thrust and keep the engines running until you have clearance.'
        : f.achieved
          ? 'Slow down relative to the ground. Check recovery gear before descent.'
          : 'Raise the low point above the atmosphere. Burn along your velocity near apoapsis.'),
    'Thermal failure': 'Try a shallower entry. Reduce speed before reaching dense air.',
    'Structural failure':
      f.q > 100000
        ? 'Throttle down in dense air and keep the nose aligned with the airflow.'
        : 'Reduce throttle as the tanks empty to limit acceleration.',
    'Landing gear failure': 'Deploy the gear, level the vehicle and reduce surface speed below 8 m/s.',
    'Soft landing': 'Deploy landing gear for a controlled touchdown.',
    'Lost in atmosphere': 'Raise periapsis before the next close approach.',
  }
  dialog(
    f.end,
    `
    <p>${escapeText(s.name)} · ${f.b.name} · T+ ${time(f.t)}</p>
    <section>${row(MoveUp, 'Peak altitude', dist(f.peak))}${row(Gauge, 'Final surface speed', num(speed, 1), 'm/s')}${row(Flame, 'Peak temperature', num(f.peakHeat), 'K')}${row(Gauge, 'Peak load', num(f.peakG, 1), 'g')}</section>
    ${s.pilot === 'manual' ? '' : '<p>' + (advice[f.end] ?? 'Review the vehicle and staging plan before launch.') + '</p>'}
    <div class="choices">${button('restart', 'Return to launchpad', 'Launchpad', 'soft')}${button('retry', 'Retry launch', 'Retry', 'soft')}${button('revise', 'Return to assembly', 'Edit vehicle', 'primary')}</div>
    ${s.career ? '<div id="testReport"></div>' + button('researchAfterFlight', 'Research', 'Research · ' + lab.balance + ' science', 'wide ' + (research(lab)?.ready ? 'primary' : 'soft')) : ''}
    ${button('afterCrash', 'Open fleet', 'Fleet · F', 'soft wide')}`,
    'end',
  )
  if (s.career) mount(element(TestReport, { f }), $('#testReport'))
}
function failure() {
  const f = s.f
  if (f.end === 'Soft landing' || reduce.matches) return finish()
  s.clean = false
  s.view = 'pad'
  s.lightPanel = false
  s.breakup = 0
  document.body.classList.add('breaking')
  sound?.cue('impact')
  render()
}
const partList = available()
let lastFocus,
  dirty = true,
  last = performance.now(),
  lastHUD = 0,
  credit = 0
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
function science(event = {}) {
  const f = s.f
  if (!s.career || !f?.testFlight) return
  const m = measure(f)
  const earned = creditScience(lab, f, { ...event, altitude: m.alt, spread: m.ap - m.pe })
  if (!earned.length) return
  save()
  notify(
    event.site
      ? event.message + ' · +' + earned[0].points + ' science'
      : earned.map((p) => p.name + ' +' + p.points).join(' · ') + ' science',
  )
  sound?.tone(960, 0.18)
  checkpointFlight()
  return true
}
function reward(award) {
  if (s.career) return
  if (award === undefined || s.medals.includes(award)) return
  const [title, , points] = missions[award]
  s.medals.push(award)
  s.science += points
  notify(title + ' · +' + points + ' science')
  save()
  return true
}
let storage
try {
  storage = window.localStorage
} catch {}
const vessels = registry(storage, () => notify('Storage unavailable · Fleet stays in this tab'))
let autosave = 0
function checkpointFlight() {
  vessels.store(session)
  autosave = performance.now() + 5000
}
function openTracking() {
  if (s.count || s.f?.end) return
  checkpointFlight()
  modal.dataset.kind = 'tracking'
  modal.replaceChildren()
  const root = document.createElement('div')
  modal.append(root)
  mount(element(Tracking, { s, entries: vessels.entries, activeId: vessels.active?.id }), root)
  modal.showModal()
}
function park(terminal) {
  vessels.park(session, terminal)
  if (workshop) {
    Object.assign(s, workshop)
    workshop = null
  }
  Object.assign(s, {
    view: 'pad',
    editingNode: false,
    controls: false,
    clean: false,
    objectId: null,
    lightPanel: false,
    conditions: false,
    minimap: false,
    breakup: null,
  })
  credit = 0
  modal.close()
  resetCamera()
}
function returnToPort(designSource, build) {
  park()
  if (build && !designSource)
    Object.assign(s, { config: emptyDesign(), name: 'Untitled', category: 'pod', search: '' })
  if (designSource) {
    const { name, checkpoint } = designSource
    const { config, origin } = checkpoint.flight
    Object.assign(s, {
      name,
      config: design(config),
      site: origin,
      scale: checkpoint.scale,
      rotation: checkpoint.rotation,
      offset: checkpoint.offset,
    })
  }
  if (build || vessels.fleet.some((entry) => entry.name === s.name)) {
    const base = s.name.replace(/ · [0-9]+$/, '')
    let i = 1
    const names = new Set(vessels.entries.map((e) => e.name))
    while (names.has(s.name)) s.name = base.slice(0, 16) + ' · ' + ++i
  }
  s.past = []
  s.future = []
  newSession()
  save()
  action(build ? 'build' : 'pad')
}
function boardFlight(checkpoint, name, existing = false) {
  if (!existing) park()
  workshop ??= {
    site: s.site,
    scale: s.scale,
    offset: s.offset,
    rotation: s.rotation,
    config: s.config,
    name: s.name,
    past: s.past,
    future: s.future,
  }
  newSession(existing ? checkpoint : replaySnapshot(checkpoint, vessels.clock))
  if (!existing) {
    vessels.begin(name, session)
    s.owned = vessels.objects(s.bodies, s.scale)
  }
  Object.assign(s, {
    config: s.f.config,
    site: s.f.origin,
    scale: session.state.scale,
    rotation: session.state.rotation,
    offset: session.state.offset,
    name,
    view: 'pad',
    past: [],
    future: [],
  })
  session.state.steer = session.state.trim = session.state.yaw = session.state.bank = 0
  send('pause', true)
  const interrupted = s.f.meeting
  if (interrupted) {
    send('removeNode')
    delete s.f.meeting
    session.state.warp = 1
  }
  checkpointFlight()
  resetCamera()
  render()
  if (interrupted) {
    const target = s.owned.find((o) => o.id === interrupted)
    if (target?.mode === 'coast' && target.b === s.f.b) visitVessel(interrupted, 'replan')
    else notify('Rendezvous cancelled · Target no longer in orbit here')
  } else if (vessels.active.mode === 'impact') notify(name + ' · Impact course · Paused at 1×')
  else notify(name + ' · Paused')
}
function visitVessel(id, command) {
  const other = s.owned.find((o) => o.id === id)
  const f = s.f
  if (!other || !f || f.b !== other.b || !canPlan(f) || f.node) return
  const target = other.at(f.t)
  const name = escapeText(other.name)
  const { range, speed } = separation(f, target)
  if (canExchange(f, other)) {
    if (command === 'give' || command === 'receive') {
      const kg = vessels.transfer(session, id, command === 'give', Number(modal.querySelector('input').value))
      if (!kg) return notify('No spare fuel or tank space.')
      modal.close()
      if (!science({ type: 'exchange' })) notify(num(kg) + ' kg transferred · ' + other.name)
      return render()
    }
    const own = tankLevels(f),
      remote = tankLevels(target)
    const capacity = Math.max(
      Math.min(own.fuel, remote.full - remote.fuel),
      Math.min(remote.fuel, own.full - own.fuel),
    )
    dialog(
      'Formation with ' + name,
      '<p>' +
        dist(range) +
        ' separation · ' +
        num(speed, 2) +
        ' m/s relative. Transfer fuel between attached tanks within 100 m and below 1 m/s.</p><section>' +
        row(Flame, escapeText(s.name), num(own.fuel) + ' / ' + num(own.full), 'kg') +
        row(Flame, name, num(remote.fuel) + ' / ' + num(remote.full), 'kg') +
        '</section><h3>Fuel to transfer · <output>' +
        Math.min(1000, Math.floor(capacity)) +
        '</output> kg</h3><input aria-label="Fuel in kilograms" type="range" min="0" max="' +
        Math.floor(capacity) +
        '" value="' +
        Math.min(1000, Math.floor(capacity)) +
        '">' +
        '<div class="choices">' +
        button(
          'give-' + id,
          'Send fuel',
          'Send fuel',
          'soft',
          own.fuel < 1 || remote.full - remote.fuel < 1,
        ) +
        button(
          'receive-' + id,
          'Receive fuel',
          'Receive fuel',
          'primary',
          remote.fuel < 1 || own.full - own.fuel < 1,
        ) +
        '</div>' +
        button('take-' + id, 'Fly other vessel', 'Fly ' + name, 'wide soft'),
      'formation',
    )
    const input = modal.querySelector('input')
    input.oninput = () => (modal.querySelector('output').value = input.value)
    return
  }
  const plans = rendezvousPlans(f, target)
  if (command === 'fast' || command === 'economy') {
    const plan = plans[command === 'fast' ? 1 : 0]
    if (!plan || plan.dv > stats(f.stages).dv) return
    f.node = plan.node
    if (!send('execute')) {
      delete f.node
      return notify('No safe approach. Try a different orbit.')
    }
    f.meeting = id
    modal.close()
    s.editingNode = false
    s.view = 'pad'
    checkpointFlight()
    return render()
  }
  const dv = stats(f.stages).dv
  dialog(
    'Rendezvous with ' + name,
    (command === 'replan'
      ? '<p>Flight interrupted. The target may have moved. Choose a new approach before burning.</p>'
      : '') +
      '<p>' +
      dist(range) +
      ' away · ' +
      num(dv) +
      ' m/s available. Three burns will bring you alongside for fuel transfer. Cancel the maneuver to fly manually.</p>' +
      (plans.length
        ? plans
            .map(
              (plan, i) =>
                '<section>' +
                row(Timer, i ? 'Fast approach' : 'Lowest fuel', time(plan.eta)) +
                row(Flame, 'Cost', num(plan.dv, 1), 'm/s') +
                button(
                  (i ? 'fast-' : 'economy-') + id,
                  i ? 'Fly fast approach' : 'Fly economical approach',
                  plan.dv > dv
                    ? 'Insufficient fuel'
                    : 'Start rendezvous · ' + plan.turns + (plan.turns === 1 ? ' lap' : ' laps'),
                  (i ? 'soft' : 'primary') + ' wide',
                  plan.dv > dv,
                ) +
                '</section>',
            )
            .join('')
        : '<p>No safe path from this orbit. Move clear of the atmosphere and moon orbits first.</p>'),
    'formation',
  )
}
function fleetAction(a) {
  if (a === 'tracking') return openTracking()
  if (a === 'previousShip' || a === 'nextShip') {
    const ships = vessels.fleet.sort((a, b) => a.number - b.number)
    if (!ships.length || (ships.length === 1 && vessels.active)) return openTracking()
    const current = ships.indexOf(vessels.active)
    const next =
      current < 0
        ? ships.at(-1)
        : ships[(current + ships.length + (a === 'nextShip' ? 1 : -1)) % ships.length]
    return fleetAction('take-' + next.id)
  }
  if (a === 'spaceCenter' || a === 'newCraft') return returnToPort(null, a === 'newCraft')
  const [op, id, index] = a.split('-')
  if (['visit', 'give', 'receive', 'economy', 'fast'].includes(op)) return visitVessel(id, op)
  const entry = vessels.find(id)
  if (!entry) return
  if (op === 'locate') {
    modal.close()
    openMap()
    selectTarget(vessels.active === entry ? 'active' : id, 'inspect', true)
    return render()
  }
  if (!unlocked(entry.checkpoint.flight.config, tier(s)))
    return notify('Switch to Sandbox to use these parts.')
  if (op === 'repeat') return returnToPort(entry, true)
  if (op === 'revisit') {
    const point = entry.history[index]?.checkpoint
    if (point) return boardFlight(point, entry.name + ' · Replay')
  }
  if (op === 'take') {
    if (vessels.active === entry) {
      modal.close()
      return action('pad')
    }
    if (['lost', 'retired', 'recovered'].includes(entry.mode)) return
    const cancelled = s.f?.node?.armed
    park()
    const checkpoint = vessels.take(id)
    boardFlight(checkpoint, entry.name, true)
    if (cancelled) notify('Previous burn cancelled · ' + entry.name + ' paused')
  }
}
function newSession(checkpoint) {
  session = createSession({
    scale: s.scale,
    rotation: s.rotation,
    offset: s.offset,
    epoch: vessels.clock,
    checkpoint,
  })
  s.director = false
  s.hangarFlights = vessels.fleet
  s.traffic = createTraffic(s.bodies)
  s.owned = vessels.objects(s.bodies, session.state.scale)
  let rewardedTick
  session.subscribe((e) => {
    if (e.type === 'fieldTrip') {
      if (s.career) {
        s.f.testFlight = { earned: [], separations: [] }
        s.f.findings = surveyed(lab)
      }
      vessels.begin('Meridian field team', session)
      checkpointFlight()
    }
    if (e.type === 'landed' && s.f.b.id === 2 && s.career) s.f.findings = surveyed(lab)
    if (e.type === 'launch') {
      if (s.career) {
        beginTest(lab, s.f)
        save()
      }
      const names = new Set(vessels.fleet.map((e) => e.name))
      const base = s.name.replace(/ · [0-9]+$/, '')
      for (let n = 2; names.has(s.name); n++) s.name = base + ' · ' + n
      vessels.begin(s.name)
    }
    const arrived = e.type === 'burn' && !s.f.node && s.f.meeting
    if (arrived || e.type === 'nodeRemoved') delete s.f.meeting
    vessels.record(e, session)
    if (['launch', 'landed', 'docked', 'orbit', 'ended', 'sample', 'burn'].includes(e.type))
      checkpointFlight()
    if (e.type === 'launch' || e.type === 'staged') trackAscent(s.f)
    if (e.message && e.tick !== rewardedTick) {
      notify(e.message)
      sound?.tone(740, 0.13)
    }
    if (arrived) {
      const other = s.owned.find((o) => o.id === arrived)
      if (canExchange(s.f, other)) {
        notify('Formation with ' + other.name)
        s.camera.zoom = s.zoom = 0.62
        s.camera.azimuth = 0.24
        sound?.cue('docked')
      } else notify('Approach complete')
    }
    if (science(e) || reward(milestone(e, s.f))) rewardedTick = e.tick
    if (s.sound) sound?.cue(e.type)
    if (e.type === 'launch') {
      sound?.tone(880, 0.4)
      s.zoom = s.camera.zoom = 1
      render()
    }
    if (e.type === 'orbit' && !s.orbits.includes(e.body)) {
      s.orbits.push(e.body)
      s.best = Math.max(s.best, s.f.peak)
      save()
    }
    if ((e.type === 'encounter' || e.type === 'transfer') && s.view === 'map') {
      if (chart.following === 'active') s.selected = s.f.b.id
      else if (chart.following === null) focus('track')
    }
    if (e.type === 'ended') {
      s.best = Math.max(s.best, s.f.peak)
      save()
      failure()
    }
  })
}
function render() {
  header()
  const cockpit = s.view === 'pad' && !!s.f
  const changed =
    document.body.dataset.view !== s.view || cockpit !== document.body.classList.contains('cockpit')
  document.body.classList.toggle('cockpit', cockpit)
  document.body.classList.toggle('cinema', cockpit && !!s.clean)
  document.body.dataset.view = s.view
  document.body.classList.toggle('flying', !!s.f)
  if (changed) layout()
  paint()
  dirty = true
}
function paint() {
  const UI = s.view === 'build' ? Assembly : s.view === 'map' ? Chart : s.f ? Flight : Pad
  mount(element(UI, { s, editNode }), hud)
  paintDebug()
  if (s.f && s.view === 'pad') {
    const m = measure(s.f)
    navball($('#ball'), s.f, m.alt < s.f.b.H || s.f.gear ? surfaceMotion(s.f, m) : m)
  }
}
function paintDebug() {
  const root = $('#diagnostics')
  if (s.debug || root.firstChild) mount(s.debug ? element(Diagnostics, { s, span: chart.span }) : null, root)
}
function resetCamera() {
  s.zoom = 1
  Object.assign(s.camera, { zoom: 1, azimuth: 0, tilt: 0 })
}
function selectTarget(value, mode, instant = false) {
  const object = mapObjects(s, mapTime(s)).find((o) => o.id === value)
  const id = object?.b.id ?? Number(value)
  const b = s.bodies[id]
  if (!b) return
  s.objectId = object?.id
  s.selected = id
  s.editingNode = false
  if (object && value !== 'active') s.showTraffic = true
  const zoom =
    mode === 'select'
      ? 'center'
      : object
        ? 'object'
        : mode === 'inspect' && b.children.length
          ? 'near'
          : 'surface'
  s.mapMode = 'selection'
  chart.focus(s, id, zoom, instant, object?.id ?? id)
  dirty = true
}
function focus(mode, instant = false) {
  if (mode === 'selection') return selectTarget(s.objectId ?? s.selected, 'inspect', instant)
  s.objectId = null
  if (mode === 'track') s.selected = s.f.b.id
  const id =
    mode === 'system'
      ? 0
      : mode === 'track'
        ? s.f.b.id
        : mode === 'near'
          ? s.bodies[s.selected].parent || s.selected
          : s.selected
  s.mapMode = mode
  chart.focus(s, id, mode, instant)
  dirty = true
}
function editNode(axis, amount) {
  if (!send('node', { axis, amount })) return
  s.editingNode = true
  paint()
  dirty = true
}
function openMap() {
  const first = s.view !== 'map'
  if (first) {
    s.mapFrom = s.view
    s.previewTime = 0
    s.previewRate = 1
    s.lastRate = 1
  }
  s.editingNode = !!s.f?.node
  s.view = 'map'
  s.selected = s.f?.b.id ?? s.site
  focus(s.f ? 'track' : s.bodies[s.site].parent ? 'near' : 'system', first)
}
function zoom(ratio, x, y, direct = false) {
  if (s.view === 'map') {
    const picked = chart.zoom(1 / ratio, x, y, direct)
    if (x != null && picked && picked !== s.selected && !s.editingNode && !s.f?.transfer) {
      s.objectId = null
      s.selected = picked
      paint()
    }
    return
  }
  s.zoom = clamp(s.zoom * ratio, s.f ? 0.12 : 0.3, s.f ? 4 : 2.1)
  dirty = true
  paint()
}
function edit(config) {
  s.past.push(s.config)
  if (s.past.length > 50) s.past.shift()
  s.future = []
  s.config = config
  save()
}
function fit(part, point) {
  if (s.view !== 'build') return
  if (part.tier > tier(s)) return notify('Research tier ' + part.tier + ' in Mission control.')
  const config =
    point?.draft ?? place(s.config, part, point ?? quickPoint(s.config, part, s.camera.azimuth), s.symmetry)
  if (!config) return notify('No compatible attachment point')
  edit(config)
  sound?.tone(420, 0.09)
  render()
}
function showPlan() {
  if (modal.dataset.kind !== 'plan' || !modal.open)
    dialog('Flight plan', '<div id="flightPlan"></div>', 'plan')
  mount(element(FlightPlan, { s }), $('#flightPlan'))
}
function planAction(a) {
  if (!complete(s.config) && !['flightPlan', 'toWorkshop'].includes(a) && !a.startsWith('recall-')) return
  if (a === 'flightPlan') s.trial = null
  else if (a === 'rehearse')
    s.trial = rehearse(s.bodies, s.site, s.config, s.career && lab.level < 3 && s.site === 2)
  else if (a === 'storeDesign') {
    const id = s.blueprints.length + 1
    s.blueprints.unshift({ name: s.name + ' #' + id, config: s.config, pilot: s.pilot })
  } else if (a.startsWith('recall-')) {
    const v = s.blueprints[Number(a.slice(7))]
    if (!unlocked(v.config, tier(s))) return alertDesign()
    edit(design(v.config))
    s.name = v.name.replace(/ #\d+$/, '')
    s.pilot = Object.hasOwn(flightModes, v.pilot) ? v.pilot : 'manual'
    s.trial = null
  } else if (a === 'toWorkshop' || a === 'acceptPlan') {
    modal.close()
    document.activeElement.blur()
    return action(a === 'toWorkshop' ? 'build' : 'pad')
  } else {
    const [name, value] = a.split('-'),
      n = Number(value)
    if (name === 'pilot' && Object.hasOwn(flightModes, value)) s.pilot = value
    else {
      const key = { height: 'target', ignite: 'airStart', fill: 'fill' }[name]
      if (!key) return
      edit(design({ ...s.config, [key]: key === 'airStart' ? !!n : n }))
      s.trial = null
    }
  }
  save()
  render()
  showPlan()
}
function alertDesign() {
  s.trial = { warning: 'This design needs parts you have not researched.', samples: [] }
  showPlan()
}
function action(a) {
  if (s.breakup != null && s.breakup < 2.25) return
  audio()
  if (
    !s.f &&
    !s.count &&
    (a === 'flightPlan' || (modal.open && modal.dataset.kind === 'plan' && a !== 'close'))
  )
    return planAction(a)
  if (a === 'telemetry' || a === 'debug') {
    if (modal.open) modal.close()
    s.debug = !s.debug
    s.clean = false
    return render()
  }
  if (a === 'inspector') s.minimap = !s.minimap
  if (a.startsWith('select-') || a === 'moons' || a === 'map') s.minimap = false
  if (a === 'worldData') s.worldData = !s.worldData
  if (a === 'director') s.director = !s.director
  if (a === 'controls') s.controls = !s.controls
  if (a === 'cinema' && s.f) s.clean = !s.clean
  if (a === 'pause' || a === 'restart' || a === 'launch' || a === 'map') s.clean = false
  if (a === 'lighting') s.lightPanel = !s.lightPanel
  if (a === 'conditions') s.conditions = !s.conditions
  if (a === 'grid') s.grid = !s.grid
  if (a === 'previewReset') {
    s.previewTime = 0
    s.previewRate = 0
    s.lastRate = 1
  }
  if (a === 'previewPause') {
    if (s.previewRate) {
      s.lastRate = s.previewRate
      s.previewRate = 0
    } else s.previewRate = s.lastRate || 1
  }
  if (a.startsWith('preview-')) s.previewRate = Number(a.slice(8))
  if (a.startsWith('epoch-') && !s.f && !s.count) {
    s.offset = epochs[a.slice(6)]
    newSession()
    save()
  }
  if (
    ['pad', 'map', 'build', 'site', 'launch', 'restart', 'closeMap', 'restoreFlight', 'loadFlight'].includes(
      a,
    )
  ) {
    s.conditions = false
    s.lightPanel = false
  }
  if (a === 'faceSun' && s.f) {
    const f = s.f
    const d = localVector(sunlight(f.bodies, f.b, f.t, f), measure(f))
    s.camera.azimuth = Math.atan2(-d.x, -d.z) + 0.16 - (s.camera.padView || 0)
    s.camera.tilt = -Math.asin(d.y) - (s.camera.follow || 0)
    s.lightPanel = false
  }
  if (a === 'sound') {
    s.sound = !s.sound
    audio()
    save()
    if (modal.open) settings()
    return
  }
  if (
    !s.count &&
    !s.f?.end &&
    /^(previousShip$|nextShip$|tracking$|newCraft$|spaceCenter$|take-|revisit-|repeat-|locate-|visit-|give-|receive-|economy-|fast-)/.test(
      a,
    )
  )
    return fleetAction(a)
  if (a === 'missions' && !s.f && !s.count) {
    modal.close()
    return expedition.open()
  }
  if (a === 'room') return flightRoom()
  if (a === 'copyInvite') return copyInvite()
  if (a === 'publicRoom') return joinRoom('public')
  if (a === 'newRoom') return joinRoom(crypto.getRandomValues(new Uint32Array(2)).join('-'))
  if (a === 'program') return program()
  if (a === 'saveFlight') {
    if (!storeFlight(session, s.name)) return notify('Unable to store flight in this browser')
    program()
    return
  }
  if (a === 'loadFlight' && s.f)
    return dialog(
      'Replace current flight?',
      '<p>Unsaved progress on this flight will be lost.</p>' +
        button('restoreFlight', 'Load flight', 'Load checkpoint', 'primary wide'),
    )
  if (a === 'loadFlight' || a === 'restoreFlight') {
    const data = savedFlight()
    if (!data) return
    const { checkpoint, name } = data
    if (!unlocked(checkpoint.flight.config, tier(s)))
      return notify('Switch to Sandbox at the pad to load this craft.')
    return boardFlight(checkpoint, name)
  }
  if (a === 'unlock') {
    if (s.career && unlock(lab)) {
      save()
      render()
      program()
      sound?.cue('docked')
    }
    return
  }
  if ((a === 'sandbox' || a === 'career') && !s.f && !s.count) {
    save()
    s.career = a === 'career'
    Object.assign(s, loadWorkshop(s.career), {
      past: [],
      future: [],
      search: '',
      category: 'pod',
    })
    if (!complete(s.config)) s.view = 'build'
    s.selected = s.site
    newSession()
    save()
    render()
    program()
    return
  }
  if (a === 'fieldTrip' && !s.f && !s.count) {
    modal.close()
    s.view = 'pad'
    resetCamera()
    send('fieldTrip', { config: s.config })
    render()
    return
  }
  if (a === 'endSurvey' && s.f?.fieldTrip) {
    return action('restart')
  }
  if (a === 'researchAfterFlight') {
    action('restart')
    return program()
  }
  if (a === 'help') return guide()
  if (a === 'settings') return settings()
  if (a === 'close') return modal.close()
  if (a === 'name') {
    dialog(
      'Rename vehicle',
      '<form><input aria-label="Vehicle name" required maxlength="22" value="' +
        escapeText(s.name) +
        '"><button class="primary wide">Save name</button></form>',
    )
    $('form input').select()
    $('form').onsubmit = (e) => {
      e.preventDefault()
      s.name = $('form input').value.trim() || s.name
      save()
      modal.close()
      render()
    }
    return
  }
  if ((a === 'rotateOn' || a === 'rotateOff') && !s.f && !s.count) {
    s.rotation = a === 'rotateOn'
    newSession()
    if (s.view === 'map') focus(s.mapMode, true)
    save()
    settings()
    render()
    return
  }
  if (a.startsWith('scale-') || Object.hasOwn(flightModes, a)) {
    if (a.startsWith('scale-')) {
      if (s.f || s.count) return
      s.scale = a === 'scale-full' ? 'full' : Number(a.slice(6))
      newSession()
      if (s.view === 'map') focus(s.mapMode, true)
    } else {
      s.pilot = a
      s.director = false
      if (s.f && !s.f.landed && !s.f.docked && !s.f.transfer && !s.f.guidance) send('pilot', a === 'assist')
    }
    settings()
    save()
    render()
    return
  }
  if (a === 'cancel') {
    send('cancel')
    render()
    return
  }
  if (s.count) return
  if (a === 'pad' || a === 'closeMap') {
    if (s.view === 'build' || (s.view === 'map' && s.mapFrom === 'build' && a === 'pad')) resetCamera()
    s.view = a === 'closeMap' && s.mapFrom === 'build' && !s.f ? 'build' : 'pad'
  }
  if (a === 'build' && !s.f) {
    s.view = 'build'
    resetCamera()
    s.camera.azimuth = 0.23
  }
  if (a === 'map') openMap()
  if (a === 'system' || a === 'near') focus(a)
  if (a === 'track' && s.f) selectTarget('active', 'magnify')
  if (a === 'surface') selectTarget(s.objectId ?? s.selected, 'magnify')
  if (a === 'follow') {
    if (chart.following !== null) chart.release()
    else selectTarget(s.objectId ?? s.selected, 'select')
  }
  if (a === 'traffic') {
    s.showTraffic = !s.showTraffic
    if (!s.showTraffic && s.objectId && s.objectId !== 'active') selectTarget(s.selected, 'inspect')
  }
  if (a === 'north') chart.north()
  if (a === 'orientSol') chart.orientSol(s)
  if (a === 'ground') {
    s.grid = true
    const track = s.f?.b.id === s.selected && canPlan(s.f)
    focus(track ? 'track' : 'surface', true)
    chart.ground(s, track)
  }
  if (a === 'fitNode' && s.f?.node) {
    s.mapMode = 'track'
    s.objectId = null
    s.selected = s.f.b.id
    chart.focus(s, s.f.b.id, 'plan')
  }
  if (
    a === 'system' ||
    a === 'near' ||
    a === 'surface' ||
    a.startsWith('select-') ||
    a.startsWith('inspect-')
  )
    s.editingNode = false
  for (const op of ['select', 'inspect', 'magnify']) {
    if (a.startsWith(op + '-')) selectTarget(a.slice(op.length + 1), op)
  }
  if (a === 'site' && !s.f && s.selected && s.selected !== 4) {
    s.site = s.selected
    s.view = 'pad'
    resetCamera()
    save()
  }
  if (a === 'details') s.details = !s.details
  if (a === 'in' || a === 'out') return zoom(a === 'in' ? 1.35 : 1 / 1.35)
  if (a === 'resetZoom') {
    if (s.view === 'map') {
      chart.north()
      focus(s.f ? 'track' : 'system')
    } else resetCamera()
  }
  if (a === 'full') {
    if (!document.fullscreenEnabled) return notify('Fullscreen unavailable in this window')
    ;(document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    ).catch(() => notify('Fullscreen unavailable'))
    return
  }
  if (s.view === 'build') {
    if (a.startsWith('category-')) {
      s.category = a.slice(9)
      s.search = ''
    }
    if (a.startsWith('fit-')) return fit(partList.find((p) => p.id === a.slice(4)))
    if (a === 'symmetry') s.symmetry = s.symmetry === 1 ? 2 : s.symmetry === 2 ? 4 : 1
    if (a.startsWith('discard-')) {
      const [, i, j, e] = a.split('-')
      edit(drop(s.config, +i, j == null ? null : +j, !!e))
    }
    if (a.startsWith('remove-') || a === 'removeLast') {
      const entries = spine(s.config)
        .flatMap((n, i) => n.sides.map((m, j) => ({ m, i, j })))
        .filter((x) => x.m.slot === 'utility')
      const target = a === 'removeLast' ? entries.at(-1) : entries[Number(a.slice(7))]
      if (target) edit(drop(s.config, target.i, target.j))
    }
    if (a.startsWith('paint-')) edit({ ...s.config, paint: Number(a.slice(6)) })
    if (a === 'defaults') {
      edit(emptyDesign())
      s.search = ''
      s.category = 'pod'
      resetCamera()
    }
    if (a.startsWith('detach-')) {
      const slot = a.slice(7)
      edit(
        drop(
          s.config,
          spine(s.config).findLastIndex((n) => n.slot === slot),
        ),
      )
    }
    if (a === 'undo' && s.past.length) {
      s.future.push(s.config)
      s.config = s.past.pop()
      save()
    }
    if (a === 'redo' && s.future.length) {
      s.past.push(s.config)
      s.config = s.future.pop()
      save()
    }
  }
  if (a === 'launch' && !s.f && !complete(s.config)) return action('build')
  if (
    a === 'launch' &&
    !s.f &&
    send('launch', { site: s.site, config: s.config, auto: s.pilot === 'assist', tier: tier(s) })
  ) {
    s.details = false
    s.zoom = 1
  }
  if (a === 'afterCrash') {
    action('restart')
    return openTracking()
  }
  if (a === 'revise' || a === 'retry') {
    action('restart')
    return action(a === 'revise' ? 'build' : 'launch')
  }
  if (a === 'backToDeck') {
    action('restart')
    return expedition.open()
  }
  if (a === 'restart') {
    park(s.f?.end ? 'lost' : s.f?.landed ? 'recovered' : 'retired')
    s.breakup = null
    document.body.classList.remove('breaking')
    if (s.f) s.best = Math.max(s.best, s.f.peak)
    save()
    newSession()
    s.view = 'pad'
    resetCamera()
    modal.close()
  }
  const f = s.f
  if (f) {
    if (a === 'maneuver' || a === 'showNode') {
      if (!f.node && !send('node')) return
      s.editingNode = true
      if (a === 'maneuver') focus('track')
    }
    if (a === 'hideNode') s.editingNode = false
    if (a === 'atAp' || a === 'atPe') return editNode('angle', a === 'atAp' ? Math.PI : 0)
    if (a === 'disarm' && f.meeting) {
      send('removeNode')
      delete f.meeting
      notify('Rendezvous cancelled · Coasting')
      return render()
    }
    if (['removeNode', 'appendNode', 'execute', 'disarm', 'circularize'].includes(a)) send(a)
    if (
      ['gear', 'entry', 'dock', 'refuel', 'undock', 'land', 'return', 'relaunch', 'sample', 'eva'].includes(a)
    ) {
      if (!send(a, a === 'relaunch' ? s.pilot === 'assist' : undefined))
        return notify('Check fuel and flight conditions.')
    }
    if (a === 'recover' && f.landed && !f.eva) {
      if (f.survey && f.b.id === 2 && f.samples.includes(f.survey.site)) {
        const first = expedition.recover(f.survey.site)
        dialog(
          s.bodies[f.survey.site].name + ' expedition recovered',
          '<p>' +
            escapeText(f.survey.material) +
            ' delivered to Terra. ' +
            (first ? 'Research awarded · +25 science' : 'Sample already catalogued.') +
            '</p><section>' +
            row(Timer, 'Mission time', time(f.t)) +
            row(Gauge, 'Landing score', f.survey.score, '/ 100') +
            row(Orbit, 'Research balance', s.science, 'science') +
            '</section>' +
            button('backToDeck', 'Expeditions', 'Return to expeditions', 'primary wide'),
        )
        return
      }
      dialog(
        'Flight recovered',
        `<p>${escapeText(s.name)} · ${f.b.name}</p><section>${row(Timer, 'Mission time', time(f.t))}${row(Gauge, 'Touchdown', num(f.touchdown.speed, 1), 'm/s')}${row(Flame, 'Peak temperature', num(f.peakHeat), 'K')}${row(Orbit, 'Samples', f.samples.length + (f.fieldSamples ?? 0))}</section>${f.testFlight ? '<div id="testReport"></div>' + button('researchAfterFlight', 'Research', 'Research · ' + lab.balance + ' science', 'soft wide') : ''}${button('restart', 'Back to launchpad', 'Back to launchpad', 'primary wide')}`,
      )
      if (f.testFlight) mount(element(TestReport, { f }), $('#testReport'))
      return
    }
    if (a === 'moons') {
      s.selected = f.b.children[0].id
      s.view = 'map'
      focus('near', true)
    }
    if (a === 'transfer') {
      const b = s.bodies[s.selected],
        plan = planTransfer(f, b) || planRoute(f, b)
      if (!plan) return notify('No clear window found. Try another parking orbit.')
      const remaining = stats(f.stages).dv
      if (plan.depart) {
        const required = plan.dv + plan.capture + plan.correction
        const days = (t) => num(t / 86400, 1) + ' days'
        dialog(
          'Fly to ' + b.name + '?',
          `<p>Guidance will wait in parking orbit, burn for escape, correct course in solar orbit and capture at ${b.name}. Time accelerates automatically. Moon encounters can disrupt insertion.</p><section>${row(Timer, 'Window opens in', days(plan.depart - f.t))}${row(Timer, 'Solar coast', days(plan.duration))}${row(Flame, 'Estimated delta-v', num(required), 'm/s')}${row(Gauge, 'Available delta-v', num(remaining), 'm/s')}</section>${button('departPlanet', 'Depart for ' + b.name, remaining < required ? 'Insufficient fuel' : 'Begin transfer', 'primary wide', remaining < required)}`,
        )
        return
      }
      dialog(
        'Fly to ' + b.name + '?',
        `<p>Guidance will wait for alignment, perform three instantaneous burns and accelerate time between maneuvers. Use manual controls to cancel.</p><section>${row(Timer, 'Transfer coast', time(plan.duration))}${row(Flame, 'Estimated delta-v', num(plan.dv + plan.capture), 'm/s')}${row(Gauge, 'Available delta-v', num(remaining), 'm/s')}</section>${button('depart', 'Begin transfer', remaining < plan.dv ? 'Insufficient fuel' : 'Begin transfer', 'primary wide', remaining < plan.dv)}`,
      )
      return
    }
    if (a === 'departPlanet') {
      if (!send('route', s.selected)) notify('Could not confirm the departure window.')
      modal.close()
    }
    if (a === 'depart') {
      send('transfer', s.selected)
      modal.close()
    }
    if (a === 'revert') {
      dialog(
        'Revert flight?',
        '<p>End this flight and return your vehicle to the launchpad. Your design and records will be saved.</p>' +
          button('restart', 'Revert flight', 'Revert flight', 'primary wide'),
      )
      return
    }
    if (['abort', 'pause', 'warp', 'stage'].includes(a)) send(a)
    if (a === 'cut' || a === 'max') send('throttle', a === 'cut' ? 0 : 1)
    if (a === 'auto') send('pilot', !f.auto)
    if (a.startsWith('hold-')) send('hold', a.slice(5))
  }
  render()
}
function frame(now) {
  const elapsed = Math.max(0, (now - last) / 1000)
  const dt = Math.min(0.25, elapsed)
  last = now
  if (expedition.active) {
    const changed = tickFleet(!!sortie?.f && !sortie.pause)
    if (changed) roomStatus()
    expedition.frame(now, changed)
    requestAnimationFrame(frame)
    return
  }
  const running = !s.pause && !modal.open && (s.count || (s.f && !s.f.end))
  if (running) {
    if (s.f?.eva && s.f.b.id === 2) s.f.walk.bearing = view ? s.camera.azimuth : 0
    credit += dt * 60
    const count = s.count
    while (credit >= 1) {
      session.tick()
      trackAscent(s.f)
      credit--
    }
    if (s.f?.testFlight && !s.f.landed && !s.f.end) science()
    if (s.f && vessels.tick(s.f, notify)) s.owned = vessels.objects(s.bodies, s.scale)
    if (now - lastHUD > 60 || (count && !s.count)) {
      paint()
      lastHUD = now
    }
    if (s.f && now > autosave) checkpointFlight()
    dirty = true
  } else credit = 0
  if (s.breakup != null && s.breakup < 2.25) {
    s.breakup += dt
    dirty = true
    if (s.breakup >= 2.25) finish()
  }
  sound?.mix(running ? s.f : null)
  if (tickFleet(!!running)) {
    roomStatus()
    const formation = fleetMilestone(s.fleet, s.f)
    if (s.career && formation === 4) science({ type: 'sync' })
    else reward(formation)
  }
  if (s.view === 'map') {
    if (!s.f && !modal.open && !document.hidden && s.previewRate) {
      s.previewTime += elapsed * s.previewRate
      dirty = true
    }
    if (chart.update(s, dt, reduce.matches)) dirty = true
    if (now - lastHUD > 100) {
      paint()
      lastHUD = now
    }
    if (lastFocus !== chart.following) {
      lastFocus = chart.following
      paint()
    }
  } else if (Math.abs(s.camera.zoom - s.zoom) > 0.0001) {
    s.camera.zoom += (s.zoom - s.camera.zoom) * (reduce.matches ? 1 : 1 - Math.exp(-dt * 18))
    dirty = true
  }
  if (dirty) {
    draw(s, now / 1000)
    if (s.debug && (!running || s.view === 'map')) paintDebug()
    dirty = false
  }
  requestAnimationFrame(frame)
}
function layout() {
  resize()
  dirty = true
}
newSession()
let sortie
const tickFleet = connectFleet(s, () => sortie ?? s)
const expedition = campaign(s, {
  onFlight: (state) => {
    sortie = state
  },
  grant(points) {
    s.science += points
    save()
  },
  submit: tickFleet.submit,
  room: flightRoom,
  sound: () => action('sound'),
  full: () => action('full'),
  leave(command, checkpoint) {
    if (checkpoint) {
      const { site, scale, offset, rotation, config } = s
      workshop = { site, scale, offset, rotation, config, name: s.name }
      newSession({ ...checkpoint, epoch: vessels.clock - checkpoint.flight.t })
      vessels.begin(s.name, session)
      checkpointFlight()
      Object.assign(s, {
        scale: session.state.scale,
        offset: session.state.offset,
        rotation: session.state.rotation,
        site: s.f.origin,
        config: s.f.config,
        view: 'pad',
      })
      const f = s.f
      if (!f.landed && !f.docked) send('pause', true)
      resetCamera()
      render()
      if (f.docked) notify('Meridian · Transfer fuel, then undock to fly')
      else if (!f.landed) notify('Orbit secured · Resume to fly or open the system map')
    } else action(command === 'build' ? 'build' : 'pad')
    layout()
  },
})
bindControls({ s, action, send, fit, paint, zoom, notify, editNode, dirty: () => (dirty = true) })
modal.addEventListener('close', () => {
  if (s.f?.end) action('restart')
})
modal.addEventListener('click', (e) => {
  if (e.target === modal && e.clientX < modal.getBoundingClientRect().left) modal.close()
})
window.addEventListener('resize', layout)
document.addEventListener('fullscreenchange', render)
window.addEventListener('pagehide', () => {
  checkpointFlight()
  if (s.f) {
    s.best = Math.max(s.best, s.f.peak)
    save()
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && s.f) {
    send('pause', true)
    render()
  }
})
window.addEventListener('load', layout)
document.fonts.ready.then(layout)
layout()
render()
if (new URLSearchParams(location.search).get('mode') === 'campaign') expedition.open()
requestAnimationFrame(frame)

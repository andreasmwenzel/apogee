import './styles/index.js'
import { campaign } from './campaign/index.js'
import { registry } from './fleet/registry.js'
import { createProgramActions } from './app/program-actions.js'
import { changeSetting } from './app/settings.js'
import { connectFleet } from './fleet/client.js'
import { createSound } from './app/sound.js'
import { surfaceMotion } from './flight/rotation.js'
import { render as mount, h as element } from 'preact'
import { Assembly, Pad } from './ui/hangar.jsx'
import { Flight, Diagnostics } from './ui/flight.jsx'
import { Chart } from './ui/map.jsx'
import { navball } from './ui/navball.js'
import { tier } from './progress/program.js'
import { complete } from './vehicle/parts.js'
import { bindControls } from './app/controls.js'
import { measure } from './flight/sim.js'
import { resize, chart, startupImages } from './render/scene.js'
import { $, modal } from './app/markup.js'
import { loadProfile } from './app/profile.js'
import { createRooms } from './app/rooms.js'
import { createDialogs } from './app/dialogs.js'
import { createNavigation } from './app/navigation.js'
import { createWorkshop } from './app/workshop.js'
import { createFleetActions, isFleetAction } from './app/fleet-actions.js'
import { createFlightEvents } from './app/flight-events.js'
import { createFrame } from './app/frame.js'
import { flightAction } from './app/flight-actions.js'

const hud = $('#hud'),
  notice = $('#notice')
const runtime = {
  session: null,
  workshop: null,
  sound: null,
  dirty: true,
  credit: 0,
  autosave: 0,
  sortie: null,
}
const invalidate = () => {
  runtime.dirty = true
}
let storage
try {
  storage = window.localStorage
} catch {}
const params = new URLSearchParams(location.search)
const profile = loadProfile(storage, params)
const { state: s, loadWorkshop } = profile
const save = () => profile.save(runtime.workshop)
Object.defineProperty(s, 'following', { get: () => chart.following })
for (const k of ['f', 'bodies', 'warp', 'count', 'pause'])
  Object.defineProperty(s, k, { get: () => runtime.session.state[k] })
const send = (type, value) => runtime.session.dispatch({ type, value })
const vessels = registry(storage, () => notify('Storage unavailable · Fleet stays in this tab'))
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
let noticeTimer
function audio() {
  if (s.sound && window.AudioContext) runtime.sound ??= createSound()
  runtime.sound?.enable(s.sound)
}
function notify(t) {
  notice.textContent = t
  notice.classList.add('show')
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => notice.classList.remove('show'), 3000)
}
// Services shared by browser controllers. Only runtime holds the replaceable session.
const host = { s, runtime, save, send, render, notify, action }
const tickFleet = connectFleet(s, () => runtime.sortie ?? s)
const { header, roomStatus, flightRoom, joinRoom, copyInvite } = createRooms({ s, tickFleet })
const { program, settings, guide, finish } = createDialogs({ s, vessels })
const { updateView, resetCamera, editNode, openMap, selectTarget, focus, zoom, navigate } = createNavigation({
  s,
  send,
  save,
  paint,
  invalidate,
  newSession: () => newSession(),
})
const { science, reward, checkpointFlight, newSession } = createFlightEvents({
  ...host,
  vessels,
  focus,
  finish,
  reduce,
})
const { park, openTracking, boardFlight, fleetAction } = createFleetActions({
  ...host,
  vessels,
  science,
  newSession,
  checkpointFlight,
  resetCamera,
  openMap,
  selectTarget,
})
const { moveStage, stagingAction, planAction, fit, editAssembly, rename } = createWorkshop({
  ...host,
  resetCamera,
})
newSession()
const expedition = campaign(s, {
  onFlight: (state) => {
    runtime.sortie = state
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
      runtime.workshop = { site, scale, offset, rotation, config, name: s.name }
      newSession({ ...checkpoint, epoch: vessels.clock - checkpoint.flight.t })
      vessels.begin(s.name, runtime.session)
      checkpointFlight()
      Object.assign(s, {
        scale: runtime.session.state.scale,
        offset: runtime.session.state.offset,
        rotation: runtime.session.state.rotation,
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

const programActions = createProgramActions({
  ...host,
  newSession,
  boardFlight,
  loadWorkshop,
  program,
  resetCamera,
})
const { frame } = createFrame({
  s,
  runtime,
  vessels,
  reduce,
  expedition,
  tickFleet,
  roomStatus,
  paint,
  paintDebug,
  notify,
  finish,
  science,
  reward,
  checkpointFlight,
})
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
  runtime.dirty = true
}
function paint() {
  const UI = s.view === 'build' ? Assembly : s.view === 'map' ? Chart : s.f ? Flight : Pad
  mount(element(UI, { s, editNode, moveStage }), hud)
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
function layout() {
  resize()
  runtime.dirty = true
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
  if (!s.count && a === 'stageList') {
    s.showStages = !s.showStages
    return render()
  }
  if (
    !s.count &&
    (a === 'staging' ||
      /^(earlier|later)-/.test(a) ||
      (modal.open && modal.dataset.kind === 'staging' && a !== 'close'))
  )
    return stagingAction(a)
  if (a === 'telemetry' || a === 'debug') {
    if (modal.open) modal.close()
    s.debug = !s.debug
    s.clean = false
    return render()
  }
  updateView(a)
  if (a === 'sound') {
    s.sound = !s.sound
    audio()
    save()
    if (modal.open) settings()
    return
  }
  if (!s.count && !s.f?.end && isFleetAction(a)) return fleetAction(a)
  if (a === 'missions' && !s.f && !s.count) {
    modal.close()
    return expedition.open()
  }
  if (a === 'room') return flightRoom()
  if (a === 'copyInvite') return copyInvite()
  if (a === 'publicRoom') return joinRoom('public')
  if (a === 'newRoom') return joinRoom(crypto.getRandomValues(new Uint32Array(2)).join('-'))
  if (Object.hasOwn(programActions, a)) return programActions[a]()
  if (a === 'help') return guide()
  if (a === 'settings') return settings()
  if (a === 'close') return modal.close()
  if (a === 'name') return rename()
  if (changeSetting(a, { s, send, newSession, focus, save, settings, render })) return
  if (a === 'cancel') {
    send('cancel')
    render()
    return
  }
  if (s.count) return
  navigate(a)
  if (a === 'in' || a === 'out') return zoom(a === 'in' ? 1.35 : 1 / 1.35)
  if (a === 'full') {
    if (!document.fullscreenEnabled) return notify('Fullscreen unavailable in this window')
    ;(document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    ).catch(() => notify('Fullscreen unavailable'))
    return
  }
  if (s.view === 'build') {
    if (a.startsWith('fit-')) return fit(a.slice(4))
    editAssembly(a)
  }
  if (a === 'launch' && !s.f && !complete(s.config)) return action('build')
  if (
    a === 'launch' &&
    !s.f &&
    send('launch', { site: s.site, config: s.config, auto: s.pilot === 'assist', tier: tier(s) })
  ) {
    s.details = false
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
  if (s.f) return flightAction(a, { s, send, notify, render, focus, editNode, expedition })
  render()
}
bindControls({ s, action, send, fit, paint, zoom, notify, editNode, dirty: invalidate })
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
if (params.get('mode') === 'campaign') expedition.open()

async function start() {
  const splash = $('#startup')
  // A failed stylesheet can leave the module running behind the reload link.
  if (splash.dataset.failed) return
  const step = $('#startup-step')
  const onPad = !expedition.active && s.view === 'pad'
  const pending = onPad ? startupImages(s.site).filter((image) => !image.complete) : []
  if (pending.length) {
    step.textContent = 'Loading ' + s.bodies[s.site].name + ' scenery'
    // Scenery can finish in the background if the connection stalls.
    let timer
    const deadline = new Promise((resolve) => {
      timer = setTimeout(resolve, 8000)
    })
    const scenery = Promise.allSettled(pending.map((image) => image.decode()))
    await Promise.race([scenery, deadline])
    clearTimeout(timer)
  }
  step.textContent = expedition.active
    ? 'Opening training expeditions'
    : onPad
      ? 'Preparing the launchpad'
      : 'Opening the hangar'
  requestAnimationFrame((now) => {
    frame(now)
    splash.dispatchEvent(new Event('ready'))
    splash.inert = true
    splash.style.pointerEvents = 'none'
    if (reduce.matches) splash.remove()
    else splash.animate({ opacity: [1, 0] }, 200).finished.then(() => splash.remove())
  })
}
start()

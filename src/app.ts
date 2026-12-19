import { promote } from './hosted/changeover.ts'
import type { ReturnFlight } from './cooperative/return-trial.ts'
import { journal } from './app/journal.ts'
import { snapshots } from './app/snapshots.ts'
import { parseSave, leaveBlocker } from './fleet/snapshot.ts'
import { unlocked } from './progress/program.ts'
import type { ImpactSettings } from './flight/impact-settings.ts'
import { connectMission } from './cooperative/client.ts'
import { roomKey } from './cooperative/protocol.ts'
import type { Runtime, Send } from './app/controllers.ts'
import { createSession } from './flight/session.ts'
import { required } from './required.ts'
import './styles/index.ts'
import { campaign } from './campaign/index.ts'
import { registry, replaySnapshot } from './fleet/registry.ts'
import { createProgramActions } from './app/program-actions.ts'
import { changeSetting } from './app/settings.ts'
import { connectFleet } from './fleet/client.ts'
import { createSound } from './app/sound.ts'
import { surfaceMotion } from './flight/rotation.ts'
import { mount } from 'svelte'
import Chat from './ui/kit/Chat.svelte'
import Notice from './ui/Notice.svelte'
import Hud from './ui/Hud.svelte'
import Diagnostics from './ui/flight/Diagnostics.svelte'
import { surface, displayState } from './ui/surface.svelte.ts'
import { navball, navigationTarget } from './ui/navball.ts'
import { tier } from './progress/program.ts'
import { systemModels } from './render/palette.ts'
import { problem } from './vehicle/assembly.ts'
import { bindControls } from './app/controls.ts'
import { measure } from './flight/sim.ts'
import { initScene, resize, chart, startupImages } from './render/scene.ts'
import { $, modal } from './app/markup.ts'
import { canDevelop, loadProfile } from './app/profile.ts'
import { createRooms } from './app/rooms.ts'
import { createDialogs } from './app/dialogs.ts'
import { createNavigation } from './app/navigation.ts'
import { createWorkshop } from './app/workshop.ts'
import { createFleetActions, isFleetAction } from './app/fleet-actions.ts'
import { createFlightEvents } from './app/flight-events.ts'
import { createFrame } from './app/frame.ts'
import type { PilotChange } from './hosted/api.ts'
import { openPlay, followSystem } from './hosted/play.ts'
import { watchErrors } from './hosted/browser-reports.ts'
import { flightAction } from './app/flight-actions.ts'

const cockpitView = surface(Hud)
const debugView = surface(Diagnostics)
const hud = $('#hud')
const main = $('main')
const notices = surface(Notice)
notices.paint(main, {})
function notify(text: string) {
  notices.paint(main, { message: { text } })
}

const runtime: Runtime = {
  session: createSession(),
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
let storage: Storage | undefined
try {
  storage = window.localStorage
} catch {}
const params = new URLSearchParams(location.search)
const hosted = location.pathname === '/play'
const missionKey = !hosted && location.protocol !== 'file:' ? (params.get('mission') ?? '') : ''
const play = hosted ? await openPlay(params.get('system') ?? '').catch(() => null) : null
const visiting = location.pathname === '/visit'
const invitation = visiting ? sessionStorage.getItem('apogee-visit') : null
const invite = invitation
  ? await (
      await import('./hosted/visits.ts')
    )
      .visit(invitation, (text, failed) => {
        $('#startup-step').textContent = text
        const retry = $<HTMLAnchorElement>('#startup a')
        retry.hidden = !failed
        retry.href = location.href
        retry.textContent = 'Retry join request'
      })
      .catch(() => undefined)
  : undefined
if (visiting && !invite) {
  $('#startup-step').textContent = 'Join request declined, expired or unavailable'
  const link = $<HTMLAnchorElement>('#startup a')
  link.href = '/systems'
  link.textContent = 'Return to solar systems'
  link.hidden = false
  await new Promise(() => {})
}
let durable = play?.system.host
  ? 'system=' + encodeURIComponent(play.system.id)
  : invite
    ? 'ticket=' + encodeURIComponent(invite.ticket)
    : ''
let shared = roomKey.test(missionKey) || !!durable
if (shared) params.set('mode', 'sandbox')
if (hosted && !play) {
  // Never fall through to the browser's standalone saves after a failed handoff.
  location.replace('/systems')
  throw new Error('Solar system unavailable')
}
if (hosted) watchErrors()
if (play) document.documentElement.dataset.theme = play.system.theme
const models = systemModels(play?.system.primaryColor)
initScene(models)
const localProfile = loadProfile(storage, params, play?.system)
const mode = localProfile.state.career ? 'career' : 'sandbox'
const systemId = play?.system.id ?? mode
const remote = play && !shared ? (await import('./hosted/cloud.ts')).cloud(play) : undefined
const db =
  shared || params.get('mode') === 'campaign'
    ? undefined
    : await journal(systemId, mode, remote, notify).catch(() => {
        if (play) {
          alert('Unable to open the saved system. Your saves have been kept.')
          location.replace('/systems')
          throw Error('System unavailable')
        }
        notify('System snapshots unavailable in this browser')
        return undefined
      })
const profile =
  play && db?.initial ? loadProfile(storage, params, play?.system, db.initial.workshop) : localProfile
let saves: ReturnType<typeof snapshots> | undefined
const { state: s, loadWorkshop } = profile
if (shared) {
  if (location.hash === '#career') {
    const draft = loadWorkshop(true)
    Object.assign(s, draft, { view: draft.workshopView })
    history.replaceState(null, '', location.pathname + location.search)
  }
  s.offset = 0
  s.site = 2
  s.selected = 2
}
const save = () => {
  if (shared && play && !play.system.shared && s.shared?.host && !s.f) {
    profile.save()
    runtime.shared?.manage('workshop', profile.serialize())
  } else if (!shared) {
    profile.save(runtime.workshop)
    saves?.dirty()
  }
}
Object.defineProperty(s, 'following', { get: () => chart.following })
for (const k of ['f', 'bodies', 'warp', 'pause'] as const)
  Object.defineProperty(s, k, {
    get: () => (k === 'warp' && s.shared ? s.shared.rate : runtime.session.state[k]),
  })
const send: Send = (...args) => {
  if (args[0] === 'impacts' && !canDevelop(s)) return false
  if (runtime.shared) return runtime.shared.send(...args)
  const command = { type: args[0], value: args[1] }
  const accepted = runtime.session.dispatch(command)
  if (accepted) runtime.transfer?.input(command)
  return accepted
}
// Null cycles through the rates.
const warpActions: Record<string, 'up' | 'down' | 'physicsUp' | 'physicsDown' | 1 | null> = {
  warp: null,
  warpUp: 'up',
  warpDown: 'down',
  warpStop: 1,
  physicsUp: 'physicsUp',
  physicsDown: 'physicsDown',
}
const vessels = registry(
  shared && !play ? undefined : storage,
  () => !shared && notify('Storage unavailable · Fleet stays in this tab'),
  play?.system,
  db?.initial?.world.fleet,
)
Object.defineProperty(s, 'groundTime', {
  get: () => (runtime.shared?.time() ?? vessels.clock) - runtime.session.state.epoch,
})
Object.defineProperty(s, 'clock', {
  get: () => runtime.shared?.time() ?? (s.f ? runtime.session.state.epoch + s.f.t : vessels.clock),
})
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
function audio() {
  if (s.sound && window.AudioContext) runtime.sound ??= createSound()
  runtime.sound?.enable(s.sound)
}
// Services shared by browser controllers. Only runtime holds the replaceable session.
const host = { s, runtime, save, send, render, notify, action }
const tickFleet = connectFleet(s, () => runtime.sortie ?? s)
const access = play?.system.hosting
  ? (await import('./hosted/visits.ts')).visits(
      play,
      (ticket, attempt) => {
        if (modal.open) modal.close()
        if (s.warp !== 1) send('warp', 1)
        if (s.f && s.pause) send('pause', false)
        return promote(systemId, ticket, attempt, runtime, required(saves).prepare)
      },
      activate,
      () => saves?.cancel(),
      () => roomStatus(),
      notify,
    )
  : undefined
const messaging = invite?.messaging ?? access?.().messaging
if (messaging) mount(Chat, { target: document.body, props: messaging })
const { roomStatus, flightRoom, joinRoom } = createRooms({ s, tickFleet, vessels }, access, async () => {
  if (runtime.shared) return 'Leave this crew before visiting another system.'
  const reason = leaveBlocker(s.f)
  if (reason) return reason
  if (!(await saves?.saveNow())) return 'Save your system before visiting a friend.'
})
const { program, settings, guide, finish, leaveSystem, pilotAccount } = createDialogs({ s, vessels }, () =>
  saves?.status(),
)
const { updateView, resetCamera, editNode, openMap, selectTarget, focus, zoom, navigate } = createNavigation({
  s,
  send,
  save,
  paint,
  invalidate,
  newSession: () => newSession(),
})
const { science, reward, checkpointFlight, newSession, downloadHistory } = createFlightEvents({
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
function local(storage: Awaited<ReturnType<typeof journal>>, live = false) {
  saves = snapshots({ ...host, vessels, newSession, resetCamera }, profile, storage, systemId, live)
  runtime.snapshot = saves.dirty
  runtime.boarded = () => saves?.begin()
}
function activate(ws?: WebSocket) {
  if (!play) return
  play.system.host = true
  saves?.stop()
  saves = undefined
  runtime.snapshot = runtime.boarded = undefined
  shared = true
  durable = 'system=' + encodeURIComponent(systemId)
  runtime.shared = connectMission('', s, runtime, render, notify, durable, ws, resume)
  render()
}
function resume(flight: ReturnFlight) {
  if (!play) return
  const owner = play
  async function recover() {
    const remote = (await import('./hosted/cloud.ts')).cloud(owner)
    const current = required(await remote.read())
    const saved = parseSave(current.json, systemId, mode, owner.system.developerMode)
    remote.revision = current.revision
    remote.head = saved.operation
    const next = await journal(systemId, mode, remote, notify)
    owner.system.host = false
    runtime.shared = undefined
    s.shared = undefined
    s.companions = []
    shared = false
    durable = ''
    if (modal.open) modal.close()
    local(next, true)
    let tick = flight.tick
    const advance = (target: number) => {
      while (tick < target) {
        if (s.f) runtime.session.tick()
        else vessels.advanceClock(1 / 60)
        tick++
      }
    }
    for (const item of flight.inputs) {
      advance(item.tick)
      runtime.session.dispatch(item.command)
    }
    advance(flight.tick + Math.floor((performance.now() - flight.started) * 0.06))
    if (s.f) vessels.tick(s.f, notify)
    saves?.checkpoint()
    render()
    notify('Personal flight · Back on this device')
  }
  void recover().catch(() => location.reload())
}
if (db) local(db)
if (shared)
  runtime.shared = connectMission(
    missionKey,
    s,
    runtime,
    render,
    notify,
    durable,
    undefined,
    resume,
    (draft, flying) => {
      if (!play || play.system.shared) return
      const restored = loadProfile(storage, params, play.system, draft)
      const workshop = restored.loadWorkshop(s.career)
      Object.assign(s, workshop, { blueprints: restored.state.blueprints })
      if (flying) runtime.workshop = { ...workshop, offset: s.offset }
    },
  )
const expedition = campaign(s, models, {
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
      const { site, offset, config } = s
      runtime.workshop = { site, offset, config, name: s.name }
      newSession(replaySnapshot(checkpoint, vessels.clock))
      vessels.begin(s.name, runtime.session)
      checkpointFlight()
      const f = required(s.f)
      Object.assign(s, {
        offset: runtime.session.state.offset,
        site: f.origin,
        config: f.config,
        view: 'pad',
      })
      if (!f.landed && !f.docked) send('pause', true)
      resetCamera()
      render()
      if (f.docked) notify('Meridian · Transfer fuel, then undock to fly')
      else if (!f.landed) notify('Orbit secured · Resume to fly or open the system map')
    } else action(command === 'build' ? 'build' : 'pad')
    layout()
  },
})

if (play)
  followSystem(
    play,
    s,
    runtime,
    vessels,
    notify,
    () => saves?.saveNow() ?? Promise.resolve(true),
    () => saves?.leaving(),
  )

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
  roomStatus()
  const cockpit = s.view === 'pad'
  const changed =
    document.body.dataset.view !== s.view || cockpit !== document.body.classList.contains('cockpit')
  document.body.classList.toggle('cockpit', cockpit)
  document.body.classList.toggle('cinema', cockpit && !!s.clean)
  document.body.dataset.view = s.view
  document.body.classList.toggle('flying', !!s.f)
  if (changed || s.clean || s.f?.eva) delete s.partMenu
  if (changed) layout()
  paint()
  runtime.dirty = true
}
function paint() {
  cockpitView.paint(hud, { s: displayState(s), editNode, moveStage })
  paintDebug()
  if (s.view === 'pad') {
    const ball = document.querySelector<HTMLCanvasElement>('#ball')
    if (!s.f) return navball(ball, { pitch: 0, yaw: 0, bank: 0 }, { v: 0, vr: 0, vt: 0, vn: 0 })
    const m = measure(s.f)
    navball(ball, s.f, m.alt < s.f.b.H || s.f.gear ? surfaceMotion(s.f, m) : m, navigationTarget(s.f, m))
  }
}
function paintDebug() {
  const root = $('#diagnostics')
  if (s.debug)
    debugView.paint(root, {
      s: displayState(s),
      span: chart.span,
      impacts: s.shared?.impacts ?? s.f?.impacts ?? runtime.session.state.impacts,
      downloadHistory,
      tune: (value: ImpactSettings) => {
        if (send('impacts', value) && !shared) {
          vessels.tune(value)
          if (s.f) checkpointFlight()
          else saves?.checkpoint()
        }
        paintDebug()
      },
    })
  else debugView.clear()
}
function layout() {
  resize()
  runtime.dirty = true
}
async function updatePilot(change: PilotChange) {
  if (!play || !s.system || !(await play.updatePilot(change))) return false
  if ('displayName' in change) {
    s.system = { ...s.system, pilot: change.displayName }
    roomStatus()
  } else {
    s.system = { ...s.system, theme: change.theme }
    document.documentElement.dataset.theme = change.theme
  }
  if (modal.open && modal.dataset.kind === 'pilot') pilotAccount(updatePilot)
  return true
}

function action(a: string): void {
  if (s.breakup != null && s.breakup < 2.25) return
  if (saves?.busy) return
  if (saves) {
    if (a === 'revert') return saves.offer()
    if (a === 'restoreLaunch' || a === 'restoreSegment')
      return void saves.restore(a === 'restoreLaunch' ? 'launch' : 'segment')
    if (a === 'exportSystem') return saves.export()
    if (a === 'syncSystem')
      return void saves.saveNow().then((ok) => {
        if (ok) {
          program()
          notify('System saved')
        }
      })
  }
  if (
    !shared &&
    s.f &&
    ([
      'tracking',
      'spaceCenter',
      'newCraft',
      'nextShip',
      'previousShip',
      'loadFlight',
      'restoreFlight',
      'leaveSystem',
      'build',
    ].includes(a) ||
      /^(take|revisit|repeat)-/.test(a))
  ) {
    const reason = leaveBlocker(s.f)
    if (reason) {
      checkpointFlight()
      return notify(reason)
    }
  }
  audio()
  if (runtime.shared) {
    if (durable) {
      const authority = s.shared?.authority
      if (a === 'leaveSystem' || a === 'crewRetire' || a === 'leaveCrew') {
        const reason = leaveBlocker(s.f)
        if (reason) return notify(reason)
        if (a !== 'crewRetire') {
          if (!s.shared?.connected || authority?.frozen) return location.assign('/systems')
          return void runtime.shared.manage('leave')
        }
      }
      const manage = runtime.shared.manage
      if (a === 'unlock') return void manage('unlock')
      if (a.startsWith('crewCede-')) return void manage('cede', Number(a.split('-')[1]))
      if (a.startsWith('crewControl-')) return void manage('control', Number(a.split('-')[1]))
      if (a === 'crewLaunchRestore' || a === 'crewSegment')
        return void manage('revert', a === 'crewLaunchRestore' ? 'launch' : 'segment')
      if (a === 'crewConfirm' || a === 'crewCancel')
        return void manage(
          a === 'crewConfirm' ? 'confirmRestore' : 'cancelRestore',
          authority?.warning?.token,
        )
    }
    if (a === 'triggerScenario') {
      runtime.shared.triggerScenario()
      return
    }
    if (s.shared && a === 'crewTags') {
      s.shared.tags = !s.shared.tags
      return render()
    }
    if (s.shared && a.startsWith('camera-')) {
      const target = a.slice(7)
      // Keep separate framing for the formation and individual ships.
      if ((target === 'group') !== (s.shared.camera === 'group')) {
        const previous = s.zoom
        s.camera.zoom = s.zoom = s.shared.alternateZoom ?? 0.32
        s.shared.alternateZoom = previous
      }
      s.shared.camera = target === 'own' ? undefined : target
      if (modal.open) modal.close()
      return render()
    }
    if (a === 'crewReady') {
      runtime.shared.ready(!s.shared?.ready)
      return
    }
    if (a === 'crewLaunch') {
      runtime.shared.launchTogether()
      return
    }
    if (!s.f && (a === 'build' || (a === 'closeMap' && s.mapFrom === 'build'))) runtime.shared.ready(false)
    if (a === 'crewStop') {
      runtime.shared.stop()
      return
    }
    if (a === 'crewRetire') {
      modal.close()
      runtime.shared.retire()
      return
    }
    if (['pause', 'restart', 'revert', 'recover', 'program', 'tracking', 'afterCrash'].includes(a))
      return flightRoom()
    if (
      a === 'site' ||
      a.startsWith('epoch-') ||
      a === 'missions' ||
      a === 'publicRoom' ||
      a === 'newRoom' ||
      a in programActions ||
      isFleetAction(a)
    )
      return notify('Unavailable in shared flight')
  }
  if (!s.f && (a === 'flightPlan' || (modal.open && modal.dataset.kind === 'plan' && a !== 'close')))
    return planAction(a)
  if (a === 'stageList') {
    s.showStages = !s.showStages
    return render()
  }
  if (
    a === 'staging' ||
    /^(earlier|later)-/.test(a) ||
    (modal.open && modal.dataset.kind === 'staging' && a !== 'close')
  )
    return stagingAction(a)
  if (a === 'debug' && !canDevelop(s)) return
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
  if (!s.f?.end && isFleetAction(a)) return fleetAction(a)
  if (a === 'missions' && !s.f) {
    modal.close()
    return expedition.open()
  }
  if (a === 'room') return flightRoom()
  if (a === 'publicRoom') return joinRoom('public')
  if (a === 'newRoom') return joinRoom(crypto.getRandomValues(new Uint32Array(2)).join('-'))
  const programAction = Object.entries(programActions).find(([key]) => key === a)
  if (programAction) return programAction[1]()
  if (a === 'help') return guide()
  if (a === 'leaveSystem') return leaveSystem()
  if (a === 'pilotAccount') return pilotAccount(updatePilot)
  if (a === 'settings') return settings()
  if (a === 'close') return modal.close()
  if (a === 'name') return rename()
  if (changeSetting(a, { s, save, render })) return
  navigate(a)
  // The system clock only turns at the pad and on the map.
  if (!shared && s.view === 'build' && !s.f && s.warp !== 1) send('warp', 1)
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
  if (a === 'stage' && !s.f) {
    const warning = problem(s.config)
    if (warning) return notify(warning)
    // Start the mission clock at the current system time.
    if (!shared && vessels.clock !== runtime.session.state.epoch) newSession()
    if (!unlocked(s.config, tier(s))) return notify('Research the required parts before launch.')
    const before = saves?.capture()
    if (!send('launch', { site: s.site, config: s.config, tier: tier(s) }))
      notify('Check ignition and liftoff thrust in Assembly')
    else {
      runtime.workshop ??= {
        config: s.config,
        name: s.name,
        site: s.site,
        offset: s.offset,
        past: s.past,
        future: s.future,
      }
      saves?.begin(before)
    }
    return
  }
  if (a === 'afterCrash') {
    action('restart')
    return openTracking()
  }
  if (a === 'revise' || a === 'retry') {
    action('restart')
    return action(a === 'revise' ? 'build' : 'stage')
  }
  if (a === 'backToDeck') {
    action('restart')
    return expedition.open()
  }
  if (a === 'restart') {
    park(s.f?.end ? 'lost' : s.f?.landed ? 'recovered' : 'retired')
    delete s.breakup
    document.body.classList.remove('breaking')
    if (s.f) s.best = Math.max(s.best, s.f.peak)
    save()
    newSession()
    s.view = 'pad'
    resetCamera()
    modal.close()
  }
  if (a in warpActions && (s.f || s.view !== 'build')) {
    const speed = warpActions[a]
    if (speed === null) send('warp')
    else send('warp', speed)
    return render()
  }
  if (s.f) return flightAction(a, { s, send, notify, render, focus, editNode, expedition })
  render()
}
bindControls({ s, action, send, fit, paint, zoom, notify, editNode, dirty: invalidate })
modal.addEventListener('cancel', () => {
  const warning = s.shared?.authority?.warning
  if (warning && modal.dataset.kind === 'room') runtime.shared?.manage('cancelRestore', warning.token)
})
modal.addEventListener('close', () => {
  if (!shared && s.f?.end) action('restart')
})
modal.addEventListener('click', (e) => {
  if (e.target === modal && e.clientX < modal.getBoundingClientRect().left) modal.close()
})
window.addEventListener('resize', layout)
document.addEventListener('fullscreenchange', render)
window.addEventListener('pagehide', () => {
  if (shared) return
  saves?.checkpoint()
  runtime.session.flushHistory('pagehide')
  checkpointFlight()
  vessels.saveClock()
  if (s.f) {
    s.best = Math.max(s.best, s.f.peak)
    save()
  }
})
document.addEventListener('visibilitychange', () => {
  if (!shared && document.hidden && s.f) {
    send('pause', true)
    render()
  }
  if (document.hidden) saves?.checkpoint()
})
window.addEventListener('load', layout)
document.fonts.ready.then(layout).catch(reportError)
layout()
render()
if (s.f?.end) finish()
if (!play && params.get('mode') === 'campaign') expedition.open()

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
    let timer: ReturnType<typeof setTimeout> | undefined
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
    else
      splash.animate({ opacity: [1, 0] }, 200).finished.then(
        () => splash.remove(),
        () => splash.remove(),
      )
  })
}
start().catch(reportError)

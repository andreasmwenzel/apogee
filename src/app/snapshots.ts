import { impactDefaults } from '../flight/impact-settings.ts'
import { model } from '../flight/history.ts'
import { rewind, type Save } from '../fleet/snapshot.ts'
import { createSession } from '../flight/session.ts'
import type { Host, Navigation } from './controllers.ts'
import type { loadProfile } from './profile.ts'
import { exportSave, type journal } from './journal.ts'
import Revert from '../ui/dialogs/Revert.svelte'
import { dialog, modal } from './markup.ts'

export function snapshots(
  {
    s,
    runtime,
    vessels,
    notify,
    render,
    newSession,
    resetCamera,
  }: Host<'s' | 'runtime' | 'vessels' | 'notify' | 'render' | 'newSession'> & Pick<Navigation, 'resetCamera'>,
  profile: ReturnType<typeof loadProfile>,
  db: Awaited<ReturnType<typeof journal>>,
  system: string,
  live = false,
) {
  let launchSnapshot: string | undefined
  let segmentSnapshot: string | undefined
  let writing = Promise.resolve(true)
  let transferring = false
  let busy = false
  let leaving = false
  let scheduled = false
  let last = 0
  let synced = 0

  function capture(): Save {
    const { lab, best, science, medals, orbits } = s
    return {
      format: 1,
      model,
      operation: crypto.randomUUID(),
      system,
      mode: s.career ? 'career' : 'sandbox',
      workshop: profile.serialize(runtime.workshop),
      world: {
        impacts: s.system?.developerMode ? runtime.session.state.impacts : undefined,
        fleet: vessels.capture(runtime.session),
        offset: s.offset,
        progress: structuredClone({ lab, best, science, medals, orbits }),
        launchSnapshot: vessels.active ? launchSnapshot : undefined,
        segmentSnapshot: vessels.active ? segmentSnapshot : undefined,
      },
    }
  }
  function store(data: Save, pin = false, previous?: Save) {
    writing = db
      .append(data, pin, previous)
      .then(() => {
        last = Date.now()
        if (pin) void sync()
        return true
      })
      .catch(() => {
        notify('Could not save · Export your system in Mission control')
        return false
      })
    return writing
  }
  async function sync() {
    const ok = await db.flush()
    if (ok) synced = Date.now()
    return ok
  }
  function checkpoint() {
    if (!busy && !leaving && !transferring) void store(capture())
  }
  function dirty() {
    if (scheduled || busy) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      checkpoint()
    })
  }
  function begin(before?: Save) {
    if (!vessels.active) return
    launchSnapshot = before?.operation
    const start = capture()
    start.world.segmentSnapshot = segmentSnapshot = start.operation
    void store(start, true, before)
  }
  function install(data: Save) {
    const { world } = data
    const { lab, ...progress } = world.progress
    Object.assign(s.lab, lab)
    Object.assign(s, progress)
    launchSnapshot = world.launchSnapshot
    segmentSnapshot = world.segmentSnapshot
    const entry = vessels.restore(world.fleet)
    const workshop = runtime.workshop ?? {
      config: s.config,
      name: s.name,
      site: s.site,
      offset: s.offset,
      past: s.past,
      future: s.future,
    }
    runtime.workshop = entry ? workshop : null
    Object.assign(s, workshop, {
      offset: world.offset,
      view: live ? s.view : entry || data.restoredFrom ? 'pad' : s.workshopView,
      editingNode: false,
      objectId: null,
      breakup: undefined,
      clean: false,
    })
    runtime.credit = 0
    runtime.autosave = performance.now() + 5000
    newSession(entry?.checkpoint)
    if (s.system?.developerMode) {
      const value = world.impacts ?? impactDefaults
      runtime.session.dispatch({ type: 'impacts', value })
      vessels.tune(value)
    }
    if (entry) {
      const f = entry.checkpoint.flight
      Object.assign(s, { config: f.config, site: f.origin, name: entry.name, past: [], future: [] })
      if (!live) runtime.session.dispatch({ type: 'pause', value: true })
    } else runtime.session.state.warp = 1
    if (!live) resetCamera()
    profile.save(runtime.workshop)
  }
  function targets() {
    return { launch: launchSnapshot, segment: segmentSnapshot }
  }
  function offer() {
    const { launch, segment } = targets()
    if (!launch && !segment) return notify('No starting snapshot for this flight')
    dialog(Revert)('Revert system?', { launch: !!launch, segment: !!segment })
  }
  async function restore(point: 'launch' | 'segment') {
    const id = targets()[point]
    if (!id || busy) return
    busy = true
    try {
      if (!(await writing)) return
      const target = await db.read(id)
      for (const vessel of target.world.fleet.entries) createSession({ checkpoint: vessel.checkpoint })
      const outgoing = capture()
      const next = rewind(outgoing, target, crypto.randomUUID())
      if (!(await store(next, true, outgoing))) return
      runtime.session.flushHistory('park')
      install(next)
      modal.close()
      render()
      notify(s.f ? 'Segment restored · Paused' : 'Launch restored')
    } catch {
      notify('Unable to restore · Current flight retained')
    } finally {
      busy = false
    }
  }
  async function prepare() {
    if (busy || leaving) throw Error('Already transferring')
    const snapshot = capture()
    transferring = true
    if (!(await store(snapshot, true)) || !(await sync())) throw Error('Sync failed')
    return snapshot
  }
  async function saveNow() {
    if (busy) return false
    return (await store(capture())) && (await sync())
  }
  const timer = setInterval(() => {
    if (!document.hidden && !busy) {
      checkpoint()
      if (s.system && Date.now() - synced >= 30000) void writing.then(sync)
    }
  }, 5000)
  if (db.initial) {
    install(db.initial)
    if (live) runtime.session.state.pause = false
    live = false
  }
  if (s.system) void sync()
  return {
    get busy() {
      return busy
    },
    capture,
    checkpoint,
    begin,
    dirty,
    restore,
    offer,
    saveNow,
    prepare,
    cancel: () => {
      transferring = false
      checkpoint()
    },
    stop: () => {
      leaving = true
      clearInterval(timer)
      db.close()
    },
    leaving: () => {
      leaving = true
    },
    export: () => exportSave(JSON.stringify(capture())),
    status: () =>
      db.status +
      (last ? ' · Local ' + new Date(last).toLocaleTimeString() : '') +
      (s.system && synced ? ' · Online ' + new Date(synced).toLocaleTimeString() : ''),
  }
}

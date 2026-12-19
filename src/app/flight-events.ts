import { flightArchive } from './flight-archive.ts'
import { canDevelop } from './profile.ts'
import { impactDefaults } from '../flight/impact-settings.ts'
import type { Host, Navigation } from './controllers.ts'
import { required } from '../required.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import type { FlightEvent } from '../flight/session.ts'
import { canExchange } from '../fleet/rendezvous.ts'
import { autoExecuteTier, beginTest, surveyed, credit as creditScience } from '../progress/career.ts'
import { createTraffic } from '../map/sandbox.ts'
import { tier, missions, milestone } from '../progress/program.ts'
import { createSession } from '../flight/session.ts'
import { measure } from '../flight/sim.ts'
import { chart } from '../render/scene.ts'

export function createFlightEvents({
  s,
  runtime,
  save,
  notify,
  render,
  vessels,
  focus,
  finish,
  reduce,
}: Host<'s' | 'runtime' | 'save' | 'notify' | 'render' | 'vessels' | 'finish' | 'reduce'> &
  Pick<Navigation, 'focus'>) {
  const archive = flightArchive(s.system, () => notify('Local replay storage unavailable'))
  function downloadHistory() {
    if (!canDevelop(s)) return
    runtime.session.flushHistory('export')
    void archive.download()
  }
  function failure() {
    const f = required(s.f)
    if (f.end === 'Soft landing' || reduce.matches) return finish()
    s.clean = false
    s.view = 'pad'
    s.lightPanel = false
    s.breakup = 0
    document.body.classList.add('breaking')
    runtime.sound?.cue('impact')
    render()
  }
  const { lab } = s
  function science(event: Partial<FlightEvent> = {}) {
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
    runtime.sound?.tone(960, 0.18)
    checkpointFlight()
    return true
  }
  function reward(award: number | undefined) {
    if (s.career) return
    if (award === undefined || s.medals.includes(award)) return
    const [title, , points] = missions[award]
    s.medals.push(award)
    s.science += points
    notify(title + ' · +' + points + ' science')
    save()
    return true
  }
  function checkpointFlight() {
    vessels.store(runtime.session)
    runtime.snapshot?.()
    runtime.autosave = performance.now() + 5000
  }
  function newSession(checkpoint?: Checkpoint) {
    // Keep warping at the pad when the system clock moves under the session.
    const warp = !checkpoint && !s.f && s.view !== 'build' ? s.warp : 1
    const impacts = s.system?.developerMode ? (runtime.session?.state.impacts ?? impactDefaults) : undefined
    runtime.session = createSession({
      traffic: runtime.shared ? undefined : vessels.traffic,
      mode: s.career ? 'standard' : 'sandbox',
      record: canDevelop(s)
        ? (segment) => {
            const id = vessels.active?.id
            if (id && !runtime.shared) void archive.append(id, segment)
          }
        : undefined,
      canAutoExecute: () => tier(s) >= autoExecuteTier,
      offset: s.offset,
      epoch: vessels.clock,
      checkpoint,
    })
    if (impacts) runtime.session.dispatch({ type: 'impacts', value: impacts })
    if (!s.f) runtime.session.state.warp = warp
    s.hangarFlights = vessels.fleet
    s.traffic = createTraffic(s.bodies)
    s.owned = vessels.objects(s.bodies)
    let rewardedTick: number | undefined
    runtime.session.subscribe((e) => {
      const f = s.f
      if (e.type === 'fieldTrip') {
        if (s.career) {
          required(f).testFlight = { earned: [], separations: [] }
          required(f).findings = surveyed(lab)
        }
        vessels.begin('Meridian field team', runtime.session)
        runtime.boarded?.()
        checkpointFlight()
      }
      if (e.type === 'landed' && f?.b.id === 2 && s.career) required(f).findings = surveyed(lab)
      if (e.type === 'launch') {
        s.clean = s.details = s.conditions = false
        if (s.career) {
          beginTest(lab, required(f))
          save()
        }
        const names = new Set(vessels.fleet.map((e) => e.name))
        const base = s.name.replace(/ · [0-9]+$/, '')
        for (let n = 2; names.has(s.name); n++) s.name = base + ' · ' + n
        vessels.begin(s.name)
      }
      const arrived = e.type === 'burn' && !f?.node && f?.meeting
      if (arrived || e.type === 'nodeRemoved') delete f?.meeting
      vessels.record(e, runtime.session)
      if (
        [
          'launch',
          'landed',
          'docked',
          'orbit',
          'ended',
          'sample',
          'burn',
          'staged',
          'finLost',
          'stagingChanged',
          'contact',
        ].includes(e.type)
      )
        checkpointFlight()
      if (e.message && e.tick !== rewardedTick) {
        notify(e.message)
        runtime.sound?.tone(740, 0.13)
      }
      if (arrived) {
        const other = s.owned.find((o) => o.id === arrived)
        if (f && other && canExchange(f, other)) {
          notify('Formation with ' + other.name)
          s.camera.zoom = s.zoom = 0.62
          s.camera.azimuth = 0.24
          runtime.sound?.cue('docked')
        } else notify('Approach complete')
      }
      if (science(e) || reward(milestone(e, s.f))) rewardedTick = e.tick
      if (s.sound) runtime.sound?.cue(e.type)
      if (e.type === 'launch') {
        runtime.sound?.tone(880, 0.4)
        render()
      }
      if (e.type === 'orbit' && e.body != null && !s.orbits.includes(e.body)) {
        s.orbits.push(e.body)
        s.best = Math.max(s.best, required(f).peak)
        save()
      }
      if (e.type === 'encounter' && s.view === 'map') {
        if (chart.following === 'active') s.selected = required(f).b.id
        else if (chart.following === null) focus('track')
      }
      if (e.type === 'ended') {
        s.best = Math.max(s.best, required(f).peak)
        save()
        failure()
      }
    })
  }

  return { science, reward, checkpointFlight, newSession, downloadHistory }
}

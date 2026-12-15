import { canExchange } from '../fleet/rendezvous.js'
import { beginTest, surveyed, credit as creditScience } from '../progress/career.js'
import { trackAscent } from '../flight/coach.js'
import { createTraffic } from '../map/sandbox.js'
import { missions, milestone } from '../progress/program.js'
import { createSession } from '../flight/session.js'
import { measure } from '../flight/sim.js'
import { chart } from '../render/scene.js'

export function createFlightEvents({ s, runtime, save, notify, render, vessels, focus, finish, reduce }) {
  function failure() {
    const f = s.f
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
    runtime.sound?.tone(960, 0.18)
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
  function checkpointFlight() {
    vessels.store(runtime.session)
    runtime.autosave = performance.now() + 5000
  }
  function newSession(checkpoint) {
    runtime.session = createSession({
      scale: s.scale,
      rotation: s.rotation,
      offset: s.offset,
      epoch: vessels.clock,
      checkpoint,
    })
    s.director = false
    s.hangarFlights = vessels.fleet
    s.traffic = createTraffic(s.bodies)
    s.owned = vessels.objects(s.bodies, runtime.session.state.scale)
    let rewardedTick
    runtime.session.subscribe((e) => {
      if (e.type === 'fieldTrip') {
        if (s.career) {
          s.f.testFlight = { earned: [], separations: [] }
          s.f.findings = surveyed(lab)
        }
        vessels.begin('Meridian field team', runtime.session)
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
          'stagingChanged',
        ].includes(e.type)
      )
        checkpointFlight()
      if (e.type === 'launch' || e.type === 'staged') trackAscent(s.f)
      if (e.message && e.tick !== rewardedTick) {
        notify(e.message)
        runtime.sound?.tone(740, 0.13)
      }
      if (arrived) {
        const other = s.owned.find((o) => o.id === arrived)
        if (canExchange(s.f, other)) {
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

  return { science, reward, checkpointFlight, newSession }
}

import { soloDebris } from '../fleet/debris.ts'
import type { Host, Events } from './controllers.ts'
import type { AppState } from './profile.ts'
import { fleetMilestone } from '../progress/program.ts'
import { draw, chart, view } from '../render/scene.ts'
import { createEvaMotion } from '../render/eva-motion.ts'
import { modal } from './markup.ts'

export function createFrame({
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
}: Host<
  | 's'
  | 'runtime'
  | 'vessels'
  | 'reduce'
  | 'expedition'
  | 'tickFleet'
  | 'roomStatus'
  | 'paint'
  | 'paintDebug'
  | 'notify'
  | 'finish'
> &
  Pick<Events, 'science' | 'reward' | 'checkpointFlight'>) {
  const eva = createEvaMotion()
  let lastFocus: AppState['following'] | undefined,
    last = performance.now(),
    lastHUD = 0
  function frame(now: number) {
    const elapsed = Math.max(0, (now - last) / 1000)
    const dt = Math.min(0.25, elapsed)
    last = now
    if (expedition.active) {
      const changed = tickFleet(!!runtime.sortie?.f && !runtime.sortie.pause)
      if (changed) roomStatus()
      expedition.frame(now, changed)
      requestAnimationFrame(frame)
      return
    }
    runtime.shared?.frame(performance.now())
    const multiplayer = s.system && modal.dataset.kind === 'room'
    const running = !s.pause && (!modal.open || multiplayer) && s.f && !s.f.end
    if (running && !runtime.shared) {
      if (s.f?.eva && s.f.walk) {
        const value = view ? s.camera.azimuth : 0
        if (value !== s.f.walk.bearing) runtime.session.dispatch({ type: 'walkBearing', value })
      }
      if (s.f?.eva) eva.tick(s.f)
      runtime.credit += dt * 60
      while (runtime.credit >= 1) {
        runtime.session.tick()
        runtime.transfer?.step()
        if (s.f?.eva) eva.tick(s.f)
        runtime.credit--
      }
      if (s.f?.testFlight && !s.f.landed && !s.f.end) science()
      if (s.f && vessels.tick(s.f, notify)) s.owned = vessels.objects(s.bodies)
      if (now - lastHUD > 60) {
        paint()
        lastHUD = now
      }
      if (s.f && now > runtime.autosave) checkpointFlight()
      runtime.dirty = true
    } else if (!s.f?.eva && !(s.f?.end && s.f.released)) runtime.credit = 0
    // Before launch the pad and the map share the system clock. Like a
    // flight, count at most a quarter second of a delayed frame.
    if (
      !runtime.shared &&
      !s.f &&
      ((s.system && s.view === 'build') || (s.view !== 'build' && !modal.open)) &&
      !document.hidden
    ) {
      if (vessels.advanceClock(dt * s.warp)) s.owned = vessels.objects(s.bodies, runtime.session.state.epoch)
      if (s.warp > 1) runtime.dirty = true
      if (now - lastHUD > (s.warp > 1 ? 100 : 1000)) {
        paint()
        lastHUD = now
        runtime.dirty = true
      }
    }
    if (!runtime.shared && s.f?.end && s.f.released && !s.pause && !modal.open) {
      runtime.credit += dt * 60
      while (runtime.credit >= 1) {
        runtime.session.tick()
        runtime.credit--
      }
      runtime.dirty = true
    }
    if (s.breakup != null && s.breakup < 2.25) {
      s.breakup += dt
      runtime.dirty = true
      if (s.breakup >= 2.25) finish()
    }
    runtime.sound?.mix(running ? s.f : null)
    if (!runtime.shared && tickFleet(!!running)) {
      roomStatus()
      const formation = fleetMilestone(s.fleet, s.f)
      if (s.career && formation === 4) science({ type: 'sync' })
      else reward(formation)
    }
    if (!runtime.shared)
      s.mapDebris = s.f ? soloDebris(vessels.debris, s.f, s.view === 'map' && !!s.showDebris) : undefined
    if (s.view === 'map') {
      if (chart.update(s, dt, reduce.matches)) runtime.dirty = true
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
      runtime.dirty = true
    }
    if (runtime.dirty) {
      draw(s, now / 1000, s.f?.eva ? eva.sample(s.f, runtime.credit) : undefined)
      if ((s.view === 'build' && s.bay?.ports) || (s.partMenu && !running)) paint()
      if (s.debug && (!running || s.view === 'map')) paintDebug()
      runtime.dirty = false
    }
    requestAnimationFrame(frame)
  }

  return { frame }
}

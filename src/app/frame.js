import { trackAscent } from '../flight/coach.js'
import { fleetMilestone } from '../progress/program.js'
import { draw, chart, view } from '../render/scene.js'
import { modal } from './markup.js'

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
}) {
  let lastFocus,
    last = performance.now(),
    lastHUD = 0
  function frame(now) {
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
    const running = !s.pause && !modal.open && (s.count || (s.f && !s.f.end))
    if (running) {
      if (s.f?.eva && s.f.b.id === 2) s.f.walk.bearing = view ? s.camera.azimuth : 0
      runtime.credit += dt * 60
      const count = s.count
      while (runtime.credit >= 1) {
        runtime.session.tick()
        trackAscent(s.f)
        runtime.credit--
      }
      if (s.f?.testFlight && !s.f.landed && !s.f.end) science()
      if (s.f && vessels.tick(s.f, notify)) s.owned = vessels.objects(s.bodies, s.scale)
      if (now - lastHUD > 60 || (count && !s.count)) {
        paint()
        lastHUD = now
      }
      if (s.f && now > runtime.autosave) checkpointFlight()
      runtime.dirty = true
    } else runtime.credit = 0
    if (s.breakup != null && s.breakup < 2.25) {
      s.breakup += dt
      runtime.dirty = true
      if (s.breakup >= 2.25) finish()
    }
    runtime.sound?.mix(running ? s.f : null)
    if (tickFleet(!!running)) {
      roomStatus()
      const formation = fleetMilestone(s.fleet, s.f)
      if (s.career && formation === 4) science({ type: 'sync' })
      else reward(formation)
    }
    if (s.view === 'map') {
      if (!s.f && !modal.open && !document.hidden && s.previewRate) {
        s.previewTime += elapsed * s.previewRate
        runtime.dirty = true
      }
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
      draw(s, now / 1000)
      if (s.debug && (!running || s.view === 'map')) paintDebug()
      runtime.dirty = false
    }
    requestAnimationFrame(frame)
  }

  return { frame }
}

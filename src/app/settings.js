import { crew, crewMember } from '../crew.js'
import { flightModes } from '../flight/coach.js'

// World changes invalidate every body's orbital state. Pilot changes can be made in flight.
export function changeSetting(a, { s, send, newSession, focus, save, settings, render }) {
  if (a === 'crewPrev' || a === 'crewNext') {
    const i = crew.indexOf(crewMember(s.explorer))
    s.explorer = crew[(i + (a === 'crewNext' ? 1 : -1) + crew.length) % crew.length].id
    save()
    render()
    return true
  }
  const rotation = a === 'rotateOn' || a === 'rotateOff'
  if (rotation || a.startsWith('scale-')) {
    if (s.f || s.count) return true
    if (rotation) s.rotation = a === 'rotateOn'
    else s.scale = a === 'scale-full' ? 'full' : Number(a.slice(6))
    newSession()
    if (s.view === 'map') focus(s.mapMode, true)
  } else if (Object.hasOwn(flightModes, a)) {
    s.pilot = a
    s.director = false
    const f = s.f
    if (f && !f.landed && !f.docked && !f.transfer && !f.guidance) send('pilot', a === 'assist')
  } else return false
  save()
  settings()
  render()
  return true
}

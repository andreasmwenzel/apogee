import type { Flight } from '../flight/sim.ts'
import { crew, crewMember } from '../crew.ts'
import { flightModes } from '../flight/coach.ts'

export function changeSetting(
  a: string,
  {
    s,
    send,
    save,
    settings,
    render,
  }: {
    s: {
      f: Pick<Flight, 'landed' | 'docked' | 'transfer' | 'guidance'> | null
      career: boolean
      director?: boolean
      pilot?: string
      explorer?: string
    }
    send: (command: 'pilot', value: boolean) => void
    save: () => void
    settings: () => void
    render: () => void
  },
) {
  if (a === 'crewPrev' || a === 'crewNext') {
    const i = crew.indexOf(crewMember(s.explorer))
    s.explorer = crew[(i + (a === 'crewNext' ? 1 : -1) + crew.length) % crew.length].id
    save()
    render()
    return true
  }
  if (!s.career && Object.hasOwn(flightModes, a)) {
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

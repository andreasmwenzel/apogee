import { crew, crewMember } from '../crew.ts'

export function changeSetting(
  a: string,
  {
    s,
    save,
    render,
  }: {
    s: {
      explorer?: string
    }
    save: () => void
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
  return false
}

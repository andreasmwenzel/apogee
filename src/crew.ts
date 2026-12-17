// Appearance belongs to the pilot, independent of the ship or flight checkpoint.
export const crew = [
  { id: 'terran', name: 'Terran', helmet: 'Gold visor', suit: '#eef4ff' },
  {
    id: 'nacre',
    name: 'Nacre',
    helmet: 'Bubble helmet',
    suit: '#d9fff9',
    accent: '#04bbbd',
    skin: '#57e6c1',
  },
  { id: 'vesper', name: 'Vesper', suit: '#45416d', accent: '#ffbc48', skin: '#ad87fa' },
  { id: 'helion', name: 'Helion', suit: '#323953', skin: '#ff893a' },
  { id: 'luma', name: 'Luma', suit: '#254184', accent: '#58faff', skin: '#6963ee' },
]

export function crewMember(id: unknown) {
  return crew.find((member) => member.id === id) ?? crew[0]
}

export function suitedCrew(id: unknown, primary: string) {
  const member = crewMember(id)
  return { ...member, accent: member.accent ?? primary }
}

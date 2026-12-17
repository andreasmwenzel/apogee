export const starNames = [
  'Altair',
  'Vega',
  'Sirius',
  'Polaris',
  'Rigel',
  'Deneb',
  'Arcturus',
  'Capella',
  'Antares',
  'Aldebaran',
  'Procyon',
  'Spica',
  'Fomalhaut',
  'Regulus',
  'Bellatrix',
  'Betelgeuse',
  'Kepler-22',
  'TRAPPIST-1',
  'HD 209458',
  '51 Pegasi',
]

export function suggestStar(systems: readonly { name: string }[]) {
  const used = new Set(systems.map(({ name }) => name.trim().toLowerCase()))
  const unused = starNames.filter((star) => !used.has(star.toLowerCase()))
  const choices = unused.length ? unused : starNames
  return choices[Math.floor(Math.random() * choices.length)]
}

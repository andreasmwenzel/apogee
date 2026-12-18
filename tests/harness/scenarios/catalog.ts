import { fourBoosters } from '../../../scripts/four-boosters.ts'
import { scenarios } from '../station/scenario.ts'
import { circularOrbit } from './placement.ts'
import type { Setup } from './run.ts'

// Small example independent of the station. Use the same blueprint twice.
export const pair: Setup = (run) => {
  const craft = fourBoosters()
  const lead = run.spawn('lead', craft, circularOrbit(200000))
  const wing = run.spawn('wing', craft, circularOrbit(200000, 90))
  run.action(lead, 'Release both booster packs', () => {
    for (const actor of [lead, wing]) run.send(actor, 'stage')
  })
}

export const catalog: ReadonlyArray<{ id: string; title: string; setup: Setup }> = [
  { id: 'crash', title: 'Fly through the station', setup: scenarios.flyby },
  { id: 'impact', title: 'Start on a collision course', setup: scenarios.crash },
  { id: 'descent', title: 'Detonate the station in atmosphere', setup: scenarios.descent },
  { id: 'entry', title: 'Fly the suborbital breakup', setup: scenarios.entry },
  { id: 'stress', title: 'Break apart P8’s station', setup: scenarios.station },
  { id: 'fly', title: 'Trigger three impacts in orbit', setup: scenarios.impacts },
  { id: 'pair', title: 'Stage two Quartet rockets', setup: pair },
]

export function experiment(id: string) {
  const entry = catalog.find((e) => e.id === id)
  if (!entry) throw Error('Choose a scenario from ' + catalog.map((e) => e.id).join(', '))
  return entry
}

import { required } from '../../../src/required.ts'
import { descent } from './flight.ts'
import { chamber, step, trials, dt } from './model.ts'

// Resolve identical approaches over several stances. Record every outcome
// rather than assuming that a larger value always improves stability.
for (const halfWidth of [1.6, 1.8, 2, 2.32, 2.5, 3.2]) {
  for (const fuel of [0, 20, 100]) {
    const outcomes = []
    for (let drift = 0; drift <= 8; drift++) {
      const w = chamber({ ...trials['Pad landing'], stance: halfWidth, drift, fuel })
      while (!w.result && w.tick < 12 / dt) step(w)
      outcomes.push(w.result || 'Moving')
    }
    console.log(JSON.stringify({ halfWidth, fuel, outcomes }))
  }
}
for (const site of [2, 5, 6, 8]) {
  for (const drift of [0, 1, 3, 6]) {
    const session = descent(site, drift)
    const f = required(session.state.f)
    while (!f.end && !f.landed && f.t < 90) session.tick()
    console.log(
      JSON.stringify({
        world: f.b.name,
        drift,
        time: f.t,
        result: f.end || f.touchdown?.outcome || 'Moving',
        travel: f.touchdown?.legs?.travel,
        lost: f.touchdown?.damage?.map((d) => d.name),
      }),
    )
  }
}
for (const drift of [4, 8, 10, 12, 22, 35, 40]) {
  const w = chamber({ ...trials.Rupture, drift })
  for (let i = 0; i < 12 / dt; i++) step(w)
  console.log(
    JSON.stringify({ drift, peakJoint: w.peak, cuts: w.hits.filter((h) => h.cut).map((h) => h.name) }),
  )
}

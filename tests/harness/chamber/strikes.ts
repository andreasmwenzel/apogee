import { chamber, step, trials, totals } from './model.ts'
// Launch the same projectile toward a specified point on the target's
// centerline. Rotate the approach vector, keeping the closing speed fixed.
for (const offset of [-4, -2.2, 0, 2.2, 4])
  for (const angle of [-20, -10, 0, 10, 20])
    for (const speed of [6, 8, 12, 22, 35]) {
      const runs = []
      for (const hz of [120, 240, 480]) {
        const a = (angle * Math.PI) / 180
        const w = chamber(
          {
            ...trials.Rupture,
            drift: speed * Math.cos(a),
            descent: -speed * Math.sin(a),
            offset: offset - 12 * Math.tan(a),
          },
          1 / hz,
        )
        const initial = totals(w.bodies)
        for (let i = 0; i < 3 * hz; i++) step(w)
        const end = totals(w.bodies)
        const breaks = w.hits.filter((h) => h.cut)
        runs.push({
          hz,
          cuts: breaks.map((h) => h.name),
          mode: w.peak.mode,
          work: breaks.reduce((v, h) => v + h.energy, 0),
          loss: initial.K - end.K,
          linear: Math.hypot(end.px - initial.px, end.py - initial.py),
          angular: Math.abs(end.L - initial.L),
        })
      }
      console.log(JSON.stringify({ offset, angle, speed, runs }))
    }

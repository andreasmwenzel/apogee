import { chamber, step, trials, totals, dt, settled, rad, type Trial } from './model.ts'
const matrix: Record<string, Trial> = {
  ...trials,
  'Side load on ice': { ...trials['Side load'], surface: 'Ice' },
  'Wide stance': { ...trials['Tip test'], stance: 2.8 },
  'Empty tank': { ...trials['Hard drop'], descent: 14, fuel: 0 },
  'Full tank': { ...trials['Hard drop'], descent: 14, fuel: 100 },
  'Rigid stack': { ...trials.Rupture, breakable: false },
  Miss: { ...trials['Direct hit'], offset: 10, drift: 40 },
}
for (const [name, trial] of Object.entries(matrix)) {
  const w = chamber(trial),
    initial = totals(w.bodies)
  let maxLinearError = 0,
    maxAngularError = 0
  for (let i = 0; i < 12 / dt; i++) {
    step(w)
    const now = totals(w.bodies)
    maxLinearError = Math.max(maxLinearError, Math.hypot(now.px - initial.px, now.py - initial.py))
    maxAngularError = Math.max(maxAngularError, Math.abs(now.L - initial.L))
  }
  const final = totals(w.bodies)
  console.log(
    JSON.stringify({
      name,
      trial,
      first: w.hits[0],
      result: w.result,
      legs: w.legs,
      peakJoint: w.peak,
      peakStrokeM: w.compression,
      cuts: w.hits.filter((h) => h.cut).map((h) => h.name),
      isolated:
        !w.plane && !trial.gravity
          ? { maxLinearError, maxAngularError, lossJ: initial.K - final.K }
          : undefined,
      bodies: w.bodies.map((b) => ({
        parts: b.pieces.map((p) => p.part.name),
        x: b.x,
        tiltDeg: b.angle / rad,
        spinRadPerSecond: b.spin,
        rest: settled(b),
      })),
    }),
  )
}

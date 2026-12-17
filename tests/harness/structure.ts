import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { flightRig } from './rig.ts'
import { replay, select } from './structure-cases.ts'

const { values } = parseArgs({
  options: {
    case: { type: 'string' },
    frame: { type: 'string', multiple: true },
    json: { type: 'boolean' },
    sweep: { type: 'boolean' },
  },
})
const rows = select(values.case, values.frame).map(({ scenario, frame }) => replay(scenario, frame))
const pairs = []
if (values.sweep) {
  assert.ok(values.case == null && values.frame == null, 'Use --sweep without a case or frame')
  // Check the first failure before redundant power can change the trajectory.
  // After the break, the same engine may draw from a different feed.
  for (const speed of [900, 1250, 1600])
    for (const angle of [-0.55, 0, 0.55])
      for (const energy of [0, 400, 10000]) {
        const input = { speed, angle }
        const single = flightRig({ ...input, backup: false }, undefined, energy)
        const backup = flightRig({ ...input, backup: true }, undefined, energy)
        let previous = 0
        for (let frame = 1; frame <= 95; frame++) {
          const label = JSON.stringify({ ...input, energy, frame })
          const connected = !single.f.finLosses?.length
          single.tick()
          backup.tick()
          const a = single.sample(),
            b = backup.sample()
          if (connected) assert.deepEqual({ ...a, backup: true }, b, label)
          assert.ok(a.used >= previous && a.used <= b.used + 1e-8, label)
          previous = a.used
          for (const data of [a, b]) {
            if (!energy) assert.equal(data.used, 0, label)
            assert.ok(data.delivery >= 0 && data.delivery <= 1 && Number.isFinite(data.thrust), label)
            for (const fin of data.fins)
              assert.ok(fin.temperature > 0 && fin.damage >= 0 && fin.damage <= 1, label)
          }
        }
        pairs.push({ ...input, energy, single: single.sample(), backup: backup.sample() })
      }
}
if (values.json) console.log(JSON.stringify({ rows, pairs }))
else {
  for (const { scenario, frame, data } of rows) {
    const lost = data.fins.filter((fin) => fin.lost != null).map((fin) => fin.id)
    console.log(
      scenario,
      'frame',
      frame,
      'lost',
      lost.join(',') || 'none',
      data.volts + ' V',
      data.thrust.toFixed(1) + ' N',
      data.used.toFixed(2) + ' kg used',
    )
  }
  if (values.sweep) console.log(pairs.length, 'paired flights passed over 95 ticks each.')
}

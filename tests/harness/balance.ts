import assert from 'node:assert/strict'
import { jumpSpeed, walkSpeed } from '../../src/flight/eva.ts'
import { createSession } from '../../src/flight/session.ts'
import { system } from '../../src/flight/sim.ts'
import { required } from '../../src/required.ts'
import type { Design } from '../../src/vehicle/parts.ts'
import { rehearse } from '../../src/vehicle/rehearsal.ts'
import { careerDesign } from './career-design.ts'
import { attemptAscent } from './manual-ascent.ts'
import { deployChute } from './recovery.ts'
import { lastFrame, rig } from './rig.ts'

const worlds = system()
const terra = worlds[2]
function vertical(config: Design) {
  const { ap, steps, peakQ, warning } = rehearse(worlds, 2, config)
  return {
    apogeeM: ap ?? null,
    aboveAtmosphere: ap != null && ap > terra.H,
    cutoffSeconds: steps.filter((step) => step.name.endsWith(' cutoff')).map((step) => step.t),
    peakPressurePa: peakQ,
    warning,
  }
}

function recovery(payload: 'pod' | 'stack') {
  const s = deployChute(payload, 90)
  const f = required(s.state.f)
  for (let i = 0; i < 15000 && !f.landed && !f.end; i++) s.tick()
  return {
    outcome: f.end || (f.landed ? 'landed' : 'timeout'),
    speedMps: f.touchdown?.speed ?? null,
    damage: f.touchdown?.damage?.map((d) => d.name) ?? [],
  }
}

const starter = careerDesign(1)
const lean = { ...starter, tank: 9, fins: 0 }
const session = createSession()
assert.ok(session.dispatch({ type: 'launch', value: { config: careerDesign(3), site: 2, tier: 3 } }))
attemptAscent(session)
const flight = required(session.state.f)
const load = rig('load')
for (let i = 0; i < lastFrame; i++) load.tick()
const report = {
  terra: { gravityMps2: terra.gravity, densityKgM3: terra.rho, atmosphereM: terra.H },
  eva: { walkMps: walkSpeed(terra), jumpMps: jumpSpeed },
  vertical: {
    starter: vertical(starter),
    finless: vertical(lean),
    withFins: vertical({ ...lean, fins: 1 }),
    tier2: vertical(careerDesign(2)),
  },
  tier3: { orbit: !!flight.orbit, end: flight.end, peakG: flight.peakG, peakHeat: flight.peakHeat },
  recovery: { pod: recovery('pod'), stack: recovery('stack') },
  firstFinLossSeconds: load.f.finLosses?.[0]?.time ?? null,
}
console.log(JSON.stringify(report, null, 2))

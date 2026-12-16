import type { AppState } from '../app/profile.ts'
import type { Flight } from '../flight/sim.ts'

import { RotateCcw, Play, Pause, FastForward } from 'lucide'
import { B, Icon, time } from './components.tsx'
import { OrbitPanel, SunStatus } from './light.tsx'

const frozen = (f: Flight) => !!(f.landed || f.docked)
export function Clock({ s }: { s: AppState }) {
  if (!s.f) return null
  return (
    <>
      <div class="flightBar group">
        <B a="pause" i={s.pause ? Play : Pause} label={s.pause ? 'Resume' : 'Pause'} />
        <span id="clock">T+ {time(s.f.t)}</span>
        {!s.f.eva && (
          <B a="warp" label="Cycle time warp" disabled={!s.worlds && frozen(s.f)}>
            {s.warp}× <Icon i={FastForward} size={16} />
          </B>
        )}
        <SunStatus s={s} />
        {!s.f.fieldTrip && <B a="revert" i={RotateCcw} label={s.worlds ? 'World fleet' : 'Revert flight'} />}
      </div>
      <OrbitPanel s={s} />
    </>
  )
}

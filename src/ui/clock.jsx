/** @jsxImportSource preact */
import { RotateCcw, Play, Pause, FastForward } from 'lucide'
import { B, Icon, time } from './components.jsx'
import { OrbitPanel, SunStatus } from './light.jsx'

const frozen = (f) => f.landed || f.docked
export function Clock({ s }) {
  return (
    <>
      <div class="flightBar group">
        <B a="pause" i={s.pause ? Play : Pause} label={s.pause ? 'Resume' : 'Pause'} />
        <span id="clock">T+ {time(s.f.t)}</span>
        {!s.f.eva && (
          <B a="warp" label="Cycle time warp" disabled={frozen(s.f)}>
            {s.warp}× <Icon i={FastForward} size={16} />
          </B>
        )}
        <SunStatus s={s} />
        {!s.f.fieldTrip && <B a="revert" i={RotateCcw} label="Revert flight" />}
      </div>
      <OrbitPanel s={s} />
    </>
  )
}

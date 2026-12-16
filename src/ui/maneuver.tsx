import type { Flight } from '../flight/sim.ts'
import type { EditNode } from '../app/controllers.ts'
import { useState } from 'preact/hooks'
import { Scan, Diamond, Minus, Plus, Trash2, X, FastForward, CircleStop } from 'lucide'
import { sequence, period, maxBurns, minBurn, maxComponent, minEta } from '../flight/maneuvers.ts'
import { clamp, rad } from '../flight/orbital-math.ts'
import { stableOrbit, stats } from '../flight/sim.ts'
import { periapsis, B, Icon, dist, num, time } from './components.tsx'

function ComponentInput({
  axis,
  label,
  node,
  edit,
}: {
  axis: 'prograde' | 'normal' | 'radial'
  label: string
  node: NonNullable<Flight['node']>
  edit: EditNode
}) {
  // Keep an incomplete sign or decimal intact across telemetry updates.
  const [draft, setDraft] = useState<string | null>(null)
  const adjust = (delta: number) => edit(axis, +(node[axis] + delta).toFixed(3))
  return (
    <div class={'burnAxis ' + axis}>
      <label for={'dv-' + axis}>{label}</label>
      <B
        i={Minus}
        size={15}
        label={'Decrease ' + axis + ' by 10 m/s'}
        onClick={() => adjust(-10)}
        disabled={node.armed}
      />
      <input
        type="number"
        step="any"
        min={-maxComponent}
        max={maxComponent}
        id={'dv-' + axis}
        value={draft ?? +node[axis].toFixed(3)}
        disabled={node.armed}
        onFocus={(e) => e.currentTarget.select()}
        onInput={(e) => {
          const input = e.currentTarget
          setDraft(input.value)
          if (!input.validity.badInput) {
            const value = clamp(Number(input.value), -maxComponent, maxComponent)
            if (!input.validity.valid) setDraft(String(value))
            edit(axis, value)
          }
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      <B
        i={Plus}
        size={15}
        label={'Increase ' + axis + ' by 10 m/s'}
        onClick={() => adjust(10)}
        disabled={node.armed}
      />
    </div>
  )
}

export function Maneuver({ f, edit, coached }: { f: Flight; edit: EditNode; coached: boolean }) {
  const legs = sequence(f)
  const last = legs.at(-1)
  if (!last || !f.node) return null
  const {
    cursor,
    total: dv,
    prediction: { result: m },
  } = last
  const armed = f.node.armed,
    node = armed ? f.node : cursor.node
  if (!node) return null
  const remaining = stats(f.stages).dv
  const invalidBurn = last.dv < minBurn || dv > remaining
  const eta = node.at - (armed ? f.t : cursor.t)
  const outbound = m.vr >= 0 && (!Number.isFinite(m.ap) || m.ap + f.b.R > f.b.soi)
  const warning =
    dv > remaining
      ? 'Insufficient fuel'
      : outbound
        ? 'Escape trajectory'
        : m.pe < 0
          ? 'Impact trajectory'
          : m.pe < f.b.H
            ? 'Atmospheric entry'
            : !Number.isFinite(m.ap) || m.ap + f.b.R > f.b.soi
              ? 'Escape trajectory'
              : ''
  return (
    <div class="panel mapInfo planner">
      <div class="burnTitle">
        <Icon i={Diamond} />
        <h2>{armed && legs.length > 1 ? legs.length + ' burns left' : 'Maneuver ' + legs.length}</h2>
        <B a="fitNode" i={Scan} label="Fit planned orbit" />
        <B a="hideNode" i={X} label="Back to system map" />
      </div>
      <div class="burnTiming">
        <strong id="eta">
          {armed ? 'T− ' : legs.length > 1 ? '+ ' : 'T− '}
          {time(Math.ceil(armed ? f.node.at - f.t : eta))}
        </strong>
        <B class="soft" a="atAp" disabled={armed} label="Move to apoapsis">
          Ap
        </B>
        <B class="soft" a="atPe" disabled={armed} label="Move to periapsis">
          Pe
        </B>
      </div>
      <input
        class="burnSlider"
        type="range"
        min={minEta}
        max={period(armed ? f : cursor)}
        step={minEta}
        value={eta}
        aria-label="Time to maneuver in seconds"
        disabled={armed}
        onInput={(e) => edit('eta', +e.currentTarget.value)}
      />
      <div class="burnHeading">
        <span>Burn vector · </span>m/s
        <B a="circularize" disabled={armed}>
          Circularize
        </B>
      </div>
      <ComponentInput axis="prograde" label="Prograde" node={{ ...node, armed }} edit={edit} />
      <ComponentInput axis="normal" label="Normal" node={{ ...node, armed }} edit={edit} />
      <ComponentInput axis="radial" label="Radial out" node={{ ...node, armed }} edit={edit} />
      <div class="burnResult" id="prediction">
        <div>
          <small>Apoapsis</small>
          {dist(m.ap)}
        </div>
        <div>
          <small>Periapsis</small>
          {periapsis(m)}
        </div>
        <div>
          <small>Inclination</small>
          {num(m.inclination / rad, 1)}°
        </div>
      </div>
      <div class="burnCost">
        <b>Δv {num(dv, 1)}</b> / {num(remaining)} m/s
      </div>
      {warning && <div class="burnWarning">{warning}</div>}
      {!armed && legs.length < maxBurns && (
        <B a="appendNode" class="soft nextBurn" disabled={invalidBurn || !stableOrbit(f.b, m)} i={Plus}>
          Add next burn
        </B>
      )}
      <div class="burnActions">
        <B a="removeNode" class="soft" i={Trash2} label={armed ? 'Cancel plan' : 'Remove last maneuver'} />
        {armed ? (
          <B a="disarm" class="primary" i={CircleStop}>
            Cancel burn
          </B>
        ) : (
          <B a="execute" class="primary" i={FastForward} disabled={invalidBurn}>
            {legs.length > 1 ? 'Fly ' + legs.length + ' burns' : 'Warp & burn'}
          </B>
        )}
      </div>
      {coached && (
        <small class="burnHint">
          {armed
            ? 'Guidance will burn at the gold marker.'
            : legs.length > 1
              ? 'Editing the last burn. Set the coast time after the previous burn, or snap to Ap or Pe. Δv includes all burns.'
              : 'Drag the gold marker to retime. Use negative values to reverse each direction.'}
        </small>
      )}
    </div>
  )
}

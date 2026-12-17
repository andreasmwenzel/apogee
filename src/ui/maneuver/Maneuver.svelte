<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import type { EditNode } from '../../app/controllers.ts'
  import { Scan, Diamond, Plus, Trash2, X, FastForward, CircleStop } from 'lucide'
  import { sequence, period, maxBurns, minBurn, minEta } from '../../flight/maneuvers.ts'
  import { rad } from '../../flight/orbital-math.ts'
  import { stableOrbit, stats } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { periapsis, dist, num, time } from '../components/model.ts'
  import ComponentInput from './ComponentInput.svelte'
  let { f, edit, coached, automatic }: { automatic: boolean; f: Flight; edit: EditNode; coached: boolean } =
    $props()
  const legs = $derived(sequence(f))
  const last = $derived(legs.at(-1))
</script>

{#if last && f.node}
  {@const {
    cursor,
    total: dv,
    prediction: { result: m },
  } = last}
  {@const armed = f.node.armed}
  {@const node = armed ? f.node : cursor.node}
  {#if node}
    {@const remaining = stats(f.stages).dv}
    {@const invalidBurn = last.dv < minBurn || dv > remaining}
    {@const eta = node.at - (armed ? f.t : cursor.t)}
    {@const outbound = m.vr >= 0 && (!Number.isFinite(m.ap) || m.ap + f.b.R > f.b.soi)}
    {@const warning =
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
                : ''}
    <div class="panel mapInfo planner">
      <div class="burnTitle">
        <Icon i={Diamond} />
        <h2>{armed && legs.length > 1 ? legs.length + ' burns left' : 'Maneuver ' + legs.length}</h2>
        <ActionButton a="fitNode" i={Scan} label="Fit planned orbit" />
        <ActionButton a="hideNode" i={X} label="Back to system map" />
      </div>
      <div class="burnTiming">
        <strong id="eta">
          {armed ? 'T− ' : legs.length > 1 ? '+ ' : 'T− '}
          {time(Math.ceil(armed ? f.node.at - f.t : eta))}
        </strong>
        <ActionButton class="soft" a="atAp" disabled={armed} label="Move to apoapsis">Ap</ActionButton>
        <ActionButton class="soft" a="atPe" disabled={armed} label="Move to periapsis">Pe</ActionButton>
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
        oninput={(e) => edit('eta', +e.currentTarget.value)}
      />
      <div class="burnHeading">
        <span>Burn vector · </span>m/s
        <ActionButton a="circularize" disabled={armed}>Circularize</ActionButton>
      </div>
      <ComponentInput axis="prograde" label="Prograde" node={{ ...node, armed }} {edit} />
      <ComponentInput axis="normal" label="Normal" node={{ ...node, armed }} {edit} />
      <ComponentInput axis="radial" label="Radial out" node={{ ...node, armed }} {edit} />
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
      {#if warning}<div class="burnWarning">{warning}</div>{/if}
      {#if !armed && legs.length < maxBurns}<ActionButton
          a="appendNode"
          class="soft nextBurn"
          disabled={invalidBurn || !stableOrbit(f.b, m)}
          i={Plus}
        >
          Add next burn
        </ActionButton>{/if}
      <div class="burnActions">
        <ActionButton
          a="removeNode"
          class="soft"
          i={Trash2}
          label={armed ? 'Cancel plan' : 'Remove last maneuver'}
        />
        {#if armed}<ActionButton a="disarm" class="primary" i={CircleStop}>Cancel burn</ActionButton>{:else}
          <ActionButton a="flyNode" class="primary" disabled={legs[0].dv < minBurn}>
            Fly manually
          </ActionButton>
          {#if automatic}<ActionButton
              a="execute"
              class="autoBurn"
              i={FastForward}
              disabled={invalidBurn}
              label={legs.length > 1 ? 'Auto-execute ' + legs.length + ' burns' : 'Auto-execute maneuver'}
            >
              Auto
            </ActionButton>{/if}
        {/if}
      </div>
      {#if coached}<small class="burnHint">
          {armed
            ? 'Guidance will burn at the gold marker.'
            : legs.length > 1
              ? 'Editing the last burn. Set the coast time after the previous burn, or snap to Ap or Pe. Δv includes all burns.'
              : 'Drag the gold marker to retime. Use negative values to reverse each direction.'}
        </small>{/if}
    </div>
  {/if}
{/if}

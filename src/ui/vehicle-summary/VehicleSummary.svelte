<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { parachute, problem } from '../../vehicle/assembly.ts'
  import { Pencil, Gauge, Layers, Weight, Flame, MoveUp } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Row from '../components/Row.svelte'
  import { num } from '../components/model.ts'
  import type { draftPerformance } from '../../flight/propulsion.ts'
  let {
    s,
    stats,
    build = false,
  }: {
    s: AppState
    stats: ReturnType<typeof draftPerformance>
    build?: boolean
  } = $props()
</script>

<div class="title">
  <h1>{s.name}</h1>
  <ActionButton a="name" i={Pencil} label="Rename vehicle" />
</div>
{#if !stats}<div class="status draftStatus">
    <i></i>
    {problem(s.config)}
  </div>{:else}
  <div class={'status ' + (stats.ratio <= 1 ? 'bad' : '')}>
    <i></i>
    {stats.ratio > 1 ? 'Ready for launch' : !stats.thrust ? 'Add ignition to Launch' : 'Insufficient thrust'}
  </div>
  {#if !build && !parachute(s.config)}<small class="needed">No parachute fitted</small>{/if}
  <section>
    <Row i={Weight} label="Total mass">
      {num(stats.mass / 1000, 1)} <small>t</small>
    </Row>
    <Row i={Flame} label="Thrust">
      {num(stats.thrust / 1000)} <small>kN</small>
    </Row>
    <Row i={Gauge} label="Delta-v">
      {num(stats.dv)} <small>m/s</small>
    </Row>
    {#if build}<Row i={MoveUp} label="Liftoff TWR">
        {num(stats.ratio, 2)}
      </Row>{:else}<Row i={Layers} label="Stages">
        {stats.stack.length}
      </Row>{/if}
  </section>
{/if}

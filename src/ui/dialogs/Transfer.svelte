<script lang="ts">
  import { Flame, Gauge, Timer } from 'lucide'
  import { num, time } from '../components/model.ts'
  import Row from '../components/Row.svelte'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    name,
    delay,
    duration,
    estimate,
    remaining,
    cost,
  }: { name: string; delay?: number; duration: number; estimate: number; remaining: number; cost: number } =
    $props()
  const days = (t: number) => num(t / 86400, 1) + ' days'
</script>

{#if delay != null}
  <p>
    Guidance will wait in parking orbit, burn for escape, correct course in solar orbit and capture at {name}.
    Time accelerates automatically. Moon encounters can disrupt insertion.
  </p>
{:else}
  <p>
    Guidance will wait for alignment, perform three instantaneous burns and accelerate time between maneuvers.
    Use manual controls to cancel.
  </p>
{/if}
<section>
  {#if delay != null}
    <Row i={Timer} label="Window opens in">{days(delay)}</Row>
    <Row i={Timer} label="Solar coast">{days(duration)}</Row>
  {:else}
    <Row i={Timer} label="Transfer coast">{time(duration)}</Row>
  {/if}
  <Row i={Flame} label="Estimated delta-v">{num(estimate)} <small>m/s</small></Row>
  <Row i={Gauge} label="Available delta-v">{num(remaining)} <small>m/s</small></Row>
</section>
<ActionButton
  a={delay != null ? 'departPlanet' : 'depart'}
  label={delay != null ? 'Depart for ' + name : 'Begin transfer'}
  class="primary wide"
  disabled={remaining < cost}
>
  {remaining < cost ? 'Insufficient fuel' : 'Begin transfer'}
</ActionButton>

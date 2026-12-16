<script lang="ts">
  import { Flame } from 'lucide'
  import { untrack } from 'svelte'
  import { num, dist } from '../components/model.ts'
  import Row from '../components/Row.svelte'
  import ActionButton from '../components/ActionButton.svelte'
  type Levels = { fuel: number; full: number }
  let {
    own,
    remote,
    name,
    other,
    id,
    range,
    speed,
    capacity,
    transfer,
  }: {
    own: Levels
    remote: Levels
    name: string
    other: string
    id: string
    range: number
    speed: number
    capacity: number
    transfer: (direction: 'send' | 'receive', kg: number) => void
  } = $props()
  let amount = $state(untrack(() => Math.min(1000, Math.floor(capacity))))
</script>

<p>
  {dist(range)} separation · {num(speed, 2)} m/s relative. Transfer fuel between attached tanks within 100 m and
  below 1 m/s.
</p>
<section>
  <Row i={Flame} label={name}>{num(own.fuel)} / {num(own.full)} <small>kg</small></Row>
  <Row i={Flame} label={other}>{num(remote.fuel)} / {num(remote.full)} <small>kg</small></Row>
</section>
<h3>Fuel to transfer · <output>{amount}</output> kg</h3>
<input aria-label="Fuel in kilograms" type="range" min="0" max={Math.floor(capacity)} bind:value={amount} />
<div class="choices">
  <ActionButton
    onclick={() => transfer('send', amount)}
    class="soft"
    disabled={own.fuel < 1 || remote.full - remote.fuel < 1}
  >
    Send fuel
  </ActionButton>
  <ActionButton
    onclick={() => transfer('receive', amount)}
    class="primary"
    disabled={remote.fuel < 1 || own.full - own.fuel < 1}
  >
    Receive fuel
  </ActionButton>
</div>
<ActionButton a={'take-' + id} label="Fly other vessel" class="wide soft">Fly {other}</ActionButton>

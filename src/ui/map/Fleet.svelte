<script lang="ts">
  import type { FleetState } from '../../fleet/client.ts'
  import { Radio, Users } from 'lucide'
  import { Navigation } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  let { fleet, selected }: { fleet: FleetState; selected?: string | null } = $props()
</script>

{#if fleet.status !== 'online'}<div class="fleetStatus">
    <Icon i={Radio} size={15} />
    {fleet.status === 'connecting' ? 'Connecting to pilots' : 'Offline flight'}
  </div>{:else}
  <div class="fleet">
    <div class="fleetStatus online">
      <Icon i={fleet.sharing ? Radio : Users} size={15} />
      <strong>{fleet.callsign}</strong>
      {#if fleet.sharing}<b>Sharing</b>{/if}
      <span>{fleet.count} online</span>
    </div>
    {#if fleet.peers.length > 0}<div class="fleetRoster" aria-label="Pilots in orbit">
        {#each fleet.peers as peer (peer.id)}
          <ActionButton
            a={'inspect-' + peer.id}
            i={Navigation}
            size={14}
            aria-pressed={selected === peer.id}
            label={'Follow ' + peer.name + ' around ' + peer.b.name}
          >
            {peer.name}
            <span>{peer.b.name}</span>
          </ActionButton>
        {/each}
      </div>{:else}<small>
        {fleet.sharing ? 'No other pilots in orbit' : 'Orbits appear while pilots coast.'}
      </small>{/if}
  </div>
{/if}

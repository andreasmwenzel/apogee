<script lang="ts">
  import type { AppState } from '../app/profile.ts'
  import type { Log } from './types.ts'
  import { ArrowUpRight, X } from 'lucide'
  import Icon from '../ui/components/Icon.svelte'
  import { chapters, medal, routes } from './record.ts'
  let {
    fleet,
    log,
    choose,
    close,
  }: {
    fleet: AppState['fleet']
    log: Log
    choose: (index: number) => void
    close: () => void
  } = $props()
  const flights = $derived(
    [...fleet.scores]
      .map(([name, scores]) => ({ name, scores, total: scores.reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total),
  )
</script>

<div class="logbook" role="dialog" aria-label="Flight records">
  <div class="deckTop">
    <h2>Flight records</h2>
    <button onclick={close} aria-label="Back to missions">
      <Icon i={X} />
    </button>
  </div>
  {#each routes as route, i}
    <div class="bookRoute">
      <div class="deckLabel">
        {route}
        {log[i * 3 + 2].returned ? ' · Sample returned' : ''}
      </div>
      {#each chapters as chapter, j}
        {@const index = i * 3 + j}
        {@const entry = log[index]}
        <button onclick={() => choose(index)}>
          <span>{chapter}</span>
          <span>{entry.attempts ? entry.attempts + ' flown' : 'Unflown'}</span>
          <strong>{entry.best ? medal(entry.best) + ' · ' + entry.best : '—'}</strong>
          <Icon i={ArrowUpRight} size={15} />
        </button>
      {/each}
    </div>
  {/each}
  <div class="deckLabel">Room standings</div>
  {#if flights.length > 0}{#each flights as { name, total }, i}
      <div class="standing">
        <span>
          {i + 1} &nbsp; {name}
          {name === fleet.callsign ? ' · You' : ''}
        </span>
        <strong>{total} / 900</strong>
      </div>
    {/each}{:else}<p>
      {fleet.status === 'online'
        ? 'Finish a mission to post the first score in this room.'
        : 'Connect to a server to compare flights with friends.'}
    </p>{/if}
  <small>
    Room standings count your best scores during this connection. Your personal records stay on this device.
  </small>
</div>

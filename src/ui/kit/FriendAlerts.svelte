<script lang="ts">
  import type { Visits } from '../../hosted/visits.ts'
  import { friendNotices } from './friend-notices.ts'
  import { untrack } from 'svelte'
  let { visits, open, paused }: { visits: Visits; open: (id?: string) => void; paused: boolean } = $props()
  type Notice = {
    key: string
    text: string
    friend?: string
    request?: Visits['requests'][number]
    start: number
  }
  let items = $state.raw<Notice[]>([])
  let now = $state(Date.now())
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000)
    return () => clearInterval(timer)
  })
  $effect(() => {
    const old = untrack(() => items)
    const events = [
      ...friendNotices(visits.friends, now),
      ...visits.requests
        .filter((r) => !r.invited && !r.failed && !r.attempt && r.expires > now)
        .map((request) => ({ request, key: request.id, text: request.name + ' asks to join' })),
    ]
    items = events
      .map((e) => ({ ...e, start: old.find((item) => item.key === e.key)?.start ?? now }))
      .sort((a, b) => b.start - a.start)
  })
</script>

<div class="alerts" aria-live="polite">
  {#each items.filter((n) => now - n.start < 20000).slice(0, 3) as item (item.key)}
    {@const request = item.request}
    <div class="notice" class:request={!!request}>
      <strong>{item.text}</strong>
      {#if request}
        <button disabled={visits.busy} onclick={() => visits.respond(request, true)}>
          {paused ? 'Resume and allow' : 'Allow'}
        </button>
        <button disabled={visits.busy} onclick={() => visits.respond(request, false)}>Decline</button>
      {/if}
      <button onclick={() => open(item.friend)}>{request ? 'Details' : 'View'}</button>
    </div>
  {/each}
</div>

<style>
  .alerts {
    position: absolute;
    top: calc(100% + 7px);
    right: 0;
    display: grid;
    gap: 6px;
    pointer-events: none;
    width: min(325px, 90vw);
  }
  :global(body:has(dialog[open], #pilot-menu:popover-open)) .alerts {
    display: none;
  }
  .notice {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    pointer-events: auto;
    color: #edf5ff;
    padding: 10px;
    border: 1px solid #496681;
    border-radius: 10px;
    background: #0b192af5;
    box-shadow: 0 5px 16px #0005;
    font-size: 14px;
  }
  .request strong {
    flex-basis: 100%;
  }
  .request button {
    flex: 1;
  }
  strong {
    flex: 1 1 160px;
    overflow-wrap: anywhere;
  }
  button {
    border: 1px solid #45637d;
    border-radius: 6px;
    padding: 6px 10px;
    font: inherit;
    color: var(--ap-accent);
    background: #172a40;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--ap-accent);
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>

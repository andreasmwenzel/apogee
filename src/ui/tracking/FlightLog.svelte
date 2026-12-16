<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { type Vessel as Ship } from '../../fleet/registry.ts'
  import { RotateCcw } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { time } from '../components/model.ts'
  let { entry, s }: { entry: Ship; s: AppState } = $props()
  const history = $derived(entry.history ?? [])
</script>

<div class="tsLogTitle">Mission log</div>
{#if history.some((event) => event.checkpoint)}<p class="tsNote">
    Resuming an event starts a separate flight and keeps this mission intact.
  </p>{/if}
{#if history.length}<ol class="tsLog">
    {#each history.map((event, i) => ({ ...event, i })).toReversed() as { text, t, body, checkpoint, i } (i)}
      <li>
        <div>
          <small>
            {s.bodies[body]?.name} · T+ {time(t)}
          </small>
          <span>{text}</span>
        </div>
        {#if checkpoint}<ActionButton
            class="soft"
            a={'revisit-' + entry.id + '-' + i}
            i={RotateCcw}
            size={14}
          >
            Resume from here
          </ActionButton>{/if}
      </li>
    {/each}
  </ol>{:else}<p class="tsNote">No events recorded yet.</p>{/if}

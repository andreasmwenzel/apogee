<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { isArchived, type Vessel as Ship } from '../../fleet/registry.ts'
  import { ChevronRight, Compass, Plus, Radar, Rocket, X } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { vesselStatus } from '../vessel-status.ts'
  import { planetImage } from '../../render/worlds.ts'
  import { serial } from './model.ts'
  import Vessel from './Vessel.svelte'
  import { untrack } from 'svelte'
  let { s, entries, activeId }: { s: AppState; entries: Ship[]; activeId?: string } = $props()
  let selection = $state<string | undefined>(untrack(() => activeId))
  function choose(value: string | undefined) {
    selection = value
  }
  let archive = $state(untrack(() => entries.length > 0 && entries.every((entry) => isArchived(entry.mode))))
  function showArchive(value: typeof archive) {
    archive = value
  }
  const group = $derived(entries.filter((entry) => isArchived(entry.mode) === archive))
  const selected = $derived(group.find((entry) => entry.id === selection) ?? group[0])
  const now = $derived(entries.reduce((latest, entry) => Math.max(latest, entry.savedAt ?? 0), 0))
  const fleetCount = $derived(entries.filter((entry) => !isArchived(entry.mode)).length)
</script>

<div class="tracking">
  <div class="tsHead">
    <Icon i={Radar} size={24} />
    <h2>Tracking station</h2>
    <ActionButton a="close" i={X} label="Close tracking station" />
  </div>
  <div class="tsSplit">
    <div class="tsSide">
      <div class="tsTabs">
        <button type="button" aria-pressed={!archive} onclick={() => showArchive(false)}>
          Fleet <b>{fleetCount}</b>
        </button>
        <button type="button" aria-pressed={archive} onclick={() => showArchive(true)}>
          Archive <b>{entries.length - fleetCount}</b>
        </button>
      </div>
      <div class="tsList">
        {#each group as entry (entry.id)}
          {@const world = s.bodies[entry.checkpoint.flight.body]}
          {@const active = entry.id === activeId}
          <button
            type="button"
            onclick={() => choose(entry.id)}
            aria-pressed={selected === entry}
            class={active ? 'tsLive' : ''}
          >
            <img src={planetImage(world)} alt="" />
            <div>
              <strong>{entry.name}</strong>
              <small>
                {serial(entry)} · {world.name} · {active ? 'Active' : vesselStatus[entry.mode]}
              </small>
            </div>
            <Icon i={ChevronRight} size={16} />
          </button>
        {/each}
      </div>
    </div>
    {#key selected?.id ?? String(archive)}<div class="tsMain">
        {#if selected}<Vessel {s} entry={selected} active={selected.id === activeId} {now} />{:else}<div
            class="tsEmpty"
          >
            <img alt="" src={planetImage(s.bodies[s.site])} />
            <h2>{archive ? 'Flight archive' : 'Your first flight'}</h2>
            <p>
              {archive
                ? 'Finished flights will appear here. Return to a recorded event or reuse a vehicle design.'
                : 'Launch a ship, then come back here to build another. Ships in stable orbits keep coasting while you fly.'}
            </p>
            {#if archive}<button class="soft" onclick={() => showArchive(false)}>
                View fleet
              </button>{:else}<ActionButton class="soft" a="spaceCenter" i={Rocket}>
                Go to launchpad
              </ActionButton>{/if}
          </div>{/if}
      </div>{/key}
  </div>
  <div class="tsFoot">
    {#if activeId != null}<ActionButton a="spaceCenter" i={Rocket}>
        Space center
      </ActionButton>{:else}<ActionButton a="missions" i={Compass}>Training</ActionButton>{/if}
    {#if activeId != null}<small>
        {s.f?.node?.armed
          ? 'Switching cancels the armed burn. Your ship will coast.'
          : 'Switch vessels with [ and ]. Your flight is saved.'}
      </small>{/if}
    <ActionButton class="primary" a="newCraft" i={Plus}>New craft</ActionButton>
  </div>
</div>

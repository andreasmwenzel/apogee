<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { Plus, Unlink, X } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { parts } from '../../vehicle/parts.ts'
  import { chuteMount, mounts, parachutes, partOf, separatorOf, spine } from '../../vehicle/assembly.ts'
  import { tier } from '../../progress/program.ts'
  import { canopyIcon } from './model.ts'
  let { s }: { s: AppState } = $props()
  const nodes = $derived(spine(s.config))
  const packs = $derived(parachutes(s.config))
  const joints = $derived([...mounts(nodes, false), ...mounts(nodes, true)])
</script>

<div class="jointList">
  {#if s.config.pod != null}{#each parts.chute as p}
      {@const pack = packs.find((m) => m.index === p.index)}
      {@const action = pack
        ? 'Remove'
        : packs.some((m) => chuteMount(m.index) === chuteMount(p.index))
          ? 'Swap'
          : 'Add'}
      {@const copies = pack?.copies ?? (p.radial ? (s.symmetry === 4 ? 4 : 2) : 1)}
      <div>
        <Icon i={canopyIcon} size={16} />
        <span>
          {copies > 1 ? copies + '× ' : ''}
          {p.name}
          <small>
            {p.drogue ? 'Braking' : 'Landing'} · {p.maxQ / 1000} kPa limit
          </small>
        </span>
        <ActionButton
          class="soft"
          a={p.index ? 'stagePack-' + p.index : 'stagePack'}
          disabled={!pack && tier(s) < p.tier}
          i={pack ? X : Plus}
          size={14}
          label={action + ' ' + p.name}
        >
          {pack ? 'Remove' : tier(s) < p.tier ? 'Tier ' + p.tier : action + ' · ' + p.dry * copies + ' kg'}
        </ActionButton>
      </div>
    {/each}{/if}
  {#each joints as { host, branch, target }}
    {@const fitted = target.separator != null}
    {@const p = separatorOf(target) ?? parts.separator[branch != null ? 1 : 0]}
    {@const required = target.slot !== 'pod'}
    <div>
      <Icon i={Unlink} size={16} />
      <span>
        {branch != null ? target.copies + '× ' : ''}
        {partOf(target).name}
        <small>
          {target.separator === -1 ? 'Built-in joint' : p.name}
          {!required && !fitted ? ' · Optional' : ''}
        </small>
      </span>
      <ActionButton
        a={'joint-' + host + (branch != null ? '-' + branch : '')}
        class={'soft' + (!fitted && required ? ' needed' : '')}
        disabled={!fitted && tier(s) < p.tier}
        i={fitted ? X : Plus}
        size={14}
        label={(fitted ? 'Remove ' : 'Fit ') + p.name + ' · ' + partOf(target).name}
      >
        {fitted ? 'Remove' : tier(s) < p.tier ? 'Tier ' + p.tier : 'Fit'}
      </ActionButton>
    </div>
  {/each}
</div>

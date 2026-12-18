<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { isSlot, groups, paintNames, paints, available } from '../../vehicle/parts.ts'
  import { hardware, quickPoint, place } from '../../vehicle/assembly.ts'
  import { paintTier } from '../../vehicle/catalog.ts'
  import { Check, Lock, RotateCcw, GripVertical, Search, Trash2 } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { tier } from '../../progress/program.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import { symbols, all } from './model.ts'
  import Mini from './Mini.svelte'
  let { s, stats }: { s: AppState; stats: ReturnType<typeof draftPerformance> } = $props()
  const fitted = $derived(hardware(s.config))
  const filtered = $derived(
    s.search
      ? all.filter((p) => (p.name + ' ' + groups[p.slot]).toLowerCase().includes(s.search.toLowerCase()))
      : all.filter((p) => p.slot === s.category),
  )
  const list = $derived(s.career ? filtered.toSorted((a, b) => a.tier - b.tier) : filtered)
</script>

<div class="panel library" style:--trim-color={paints[s.config.paint]}>
  {#if s.dragSource && s.dragPart}
    {@const source = s.dragSource}
    {@const copies = source.part.copies ?? 1}
    <div class="removeDrop">
      <Icon i={Trash2} size={26} />
      <strong>Drop here to remove</strong>
      <span>
        {#if source.i === 0 && source.j == null}
          Entire vehicle
        {:else if source.tail?.length}
          {s.dragPart.name} and everything below
        {:else}
          {copies > 1 ? copies + '× ' : ''}{s.dragPart.name}
        {/if}
      </span>
      <small>Delete</small>
    </div>
  {/if}
  <div class="title">
    <h2>
      Parts{' '}
      <small>
        {s.career ? available(tier(s)).length + '/' : ''}
        {all.length}
      </small>
    </h2>
    <ActionButton a="defaults" label="Clear vehicle" i={RotateCcw} />
  </div>
  <label class="search">
    <Icon i={Search} size={15} />
    <input type="search" value={s.search} id="search" aria-label="Find a part" placeholder="Find a part" />
  </label>
  <div class="shelf">
    <div class="categories">
      {#each Object.entries(groups) as [k, title]}
        <ActionButton
          a={'category-' + k}
          class={!s.search && s.category === k ? 'active' : ''}
          i={isSlot(k) ? symbols[k] : undefined}
          label={title}
        >
          {title}
        </ActionButton>
      {/each}
    </div>
    {#key s.category}<div class="inventory">
        {#each list as p (p.id)}
          {@const on = fitted.includes(p)}
          {@const next =
            stats &&
            s.career &&
            !on &&
            p.tier <= tier(s) &&
            place(s.config, p, quickPoint(s.config, p), s.symmetry)}
          {@const alt = next ? draftPerformance(next, s.bodies[s.site]) : null}
          {@const change = (n: number, d: number) => (n > 0 ? '+' : '') + n.toFixed(d)}
          <ActionButton
            disabled={p.tier > tier(s)}
            data-part={p.id}
            a={'fit-' + p.id}
            class={on ? 'installed' : ''}
            label={p.name +
              ' · Tier ' +
              p.tier +
              ' · Impact limit ' +
              p.impact +
              ' m/s' +
              ('seaIsp' in p && p.seaIsp
                ? ' · Isp ' + Math.round(p.seaIsp) + ' s sea level / ' + p.isp + ' s vacuum'
                : '') +
              (p.slot === 'pod' ? ' · ' + p.torque / 1000 + ' kN·m wheels · ' + p.battery + ' EC' : '') +
              ' · Drag to mount or click to fit'}
          >
            <Mini part={p} />
            <span>
              <strong>{p.name}</strong>
              <small>{p.tier > tier(s) ? 'Research tier ' + p.tier : p.info}</small>
              {#if p.slot === 'boost' && p.tier <= tier(s)}<small>
                  {p.dry.toLocaleString('en-US')} kg dry
                </small>{/if}
              {#if alt && stats}<small class="delta">
                  {change(alt.dv - stats.dv, 0)} m/s · {change(alt.ratio - stats.ratio, 2)} TWR
                </small>{/if}
            </span>
            <span class="grip">
              <Icon i={on ? Check : GripVertical} size={14} />
            </span>
          </ActionButton>
        {/each}
        {#if !list.length}<p>No matching parts</p>{/if}
      </div>{/key}
  </div>
  <div class="paints">
    {#each paints as p, i}
      {@const level = paintTier(i, s.system?.primaryColor)}
      {@const locked = level > tier(s)}
      <ActionButton
        a={'paint-' + i}
        class={s.config.paint === i ? 'on' : ''}
        disabled={locked}
        aria-pressed={s.config.paint === i}
        label={paintNames[i] + (locked ? ' · Research tier ' + level : '')}
      >
        <i style:background={p} style:color={i === 4 || i === 7 ? '#152238' : 'white'}>
          {#if i === s.config.paint}<Icon i={Check} size={14} />{:else if locked}<Icon
              i={Lock}
              size={13}
            />{/if}
        </i>
      </ActionButton>
    {/each}
  </div>
</div>

<style>
  .removeDrop {
    position: absolute;
    inset: 5px;
    z-index: 2;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 7px;
    padding: 12px;
    text-align: center;
    border: 1px dashed #ffb1a1;
    border-radius: var(--ap-radius);
    background: #101c2fee;
    color: #ffb1a1;
    pointer-events: none;
  }
  .removeDrop:global(.active) {
    background: #49252cf5;
    border-style: solid;
  }
  .removeDrop span {
    font-size: 14px;
    color: var(--ap-text);
  }
  .removeDrop small {
    font: 12px var(--ap-mono);
    color: var(--ap-muted);
  }
  @media (pointer: coarse) {
    .removeDrop small {
      display: none;
    }
  }
</style>

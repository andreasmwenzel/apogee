<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { isSlot, groups, paintNames, paints, available, parts, type Part } from '../../vehicle/parts.ts'
  import { hardware, quickPoint, place, tankHeight } from '../../vehicle/assembly.ts'
  import { paintTier } from '../../vehicle/catalog.ts'
  import { Check, Lock, RotateCcw, GripVertical, ArrowRight, Search, Trash2 } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { tier } from '../../progress/program.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import Filters from './Filters.svelte'
  import type { Family } from '../../vehicle/catalog/types.ts'
  import { symbols, all, familyColors, partLabel, inRange } from './model.ts'
  import Mini from './Mini.svelte'
  let { s, stats }: { s: AppState; stats: ReturnType<typeof draftPerformance> } = $props()
  const fitted = $derived(hardware(s.config))
  const slot = $derived(s.category === 'tank' || s.category === 'engine' ? s.category : null)
  let family = $state<Family | ''>('')
  let diameter = $state(0)
  let range = $state(0)
  let selected = $state.raw<Part>()
  $effect(() => {
    if (!slot) {
      family = ''
      diameter = 0
    }
    range = 0
    selected = undefined
  })
  const list = $derived.by(() => {
    const query = s.search.trim().toLowerCase()
    const filtered = all.filter((p) => {
      if (slot && family && (!('family' in p) || p.family !== family)) return false
      if (slot && diameter && (!('diameter' in p) || p.diameter !== diameter)) return false
      if (slot && range && !inRange(p, slot, range)) return false
      return query
        ? (partLabel(p) + ' ' + groups[p.slot]).toLowerCase().includes(query)
        : p.slot === s.category
    })
    return s.career ? filtered.sort((a, b) => a.tier - b.tier) : filtered
  })
  const related = $derived.by(() => {
    const p =
      selected && list.includes(selected) ? selected : (list.find((p) => fitted.includes(p)) ?? list[0])
    if (!p || !('family' in p)) return
    const target = p.slot === 'tank' ? 'engine' : 'tank'
    const matches = parts[target].filter(
      (other) => other.family === p.family && other.diameter === p.diameter,
    )
    const example =
      matches.find((other) => fitted.includes(other)) ??
      matches.find((other) => other.name.replace(/ tank$/, '') === p.name.replace(/ tank$/, '')) ??
      matches.find((other) => other.tier <= tier(s)) ??
      matches[0]
    return example && { target, example, count: matches.length }
  })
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
        {#if slot || s.search}{list.length}/{s.search ? all.length : slot ? parts[slot].length : all.length}
        {:else}{s.career ? available(tier(s)).length + '/' : ''}{all.length}{/if}
      </small>
    </h2>
    <ActionButton a="defaults" label="Clear vehicle" i={RotateCcw} />
  </div>
  <div class="find">
    <label class="search">
      <Icon i={Search} size={15} />
      <input
        type="search"
        value={s.search}
        id="search"
        aria-label="Find a part"
        placeholder="Find a part or family"
      />
    </label>
    {#if slot}<Filters {slot} bind:family bind:diameter bind:range />{/if}
  </div>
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
            onfocus={() => (selected = p)}
            label={partLabel(p) +
              ('diameter' in p ? ' · Ø ' + p.diameter + ' m' : '') +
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
              <strong>
                {#if 'family' in p}<b style:color={familyColors[p.family]}>{p.family}</b>{' '}{/if}{p.slot ===
                'tank'
                  ? p.name.replace(/ tank$/, '')
                  : p.name}
              </strong>
              <small>
                {#if 'diameter' in p}Ø {p.diameter} m ·
                {/if}{p.tier > tier(s)
                  ? 'Research tier ' + p.tier
                  : p.slot === 'engine'
                    ? (p.force / 1000).toLocaleString('en-US') +
                      ' kN · ' +
                      (p.model === 'vacuum' || p.model === 'halo' ? 'Vacuum' : p.isp + ' s')
                    : p.info}
              </small>
              {#if (p.slot === 'tank' || p.slot === 'engine') && p.tier <= tier(s)}
                <small>
                  {p.slot === 'tank'
                    ? Number(tankHeight(p).toFixed(2)) + ' m'
                    : p.bells + (p.bells === 1 ? ' bell' : ' bells')} · {p.dry / 1000} t dry
                </small>
              {/if}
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
  {#if related}
    {@const match = related.example}
    <button
      class="related"
      data-do={'category-' + related.target}
      onclick={() => {
        family = match.family
        diameter = match.diameter
        range = 0
      }}
    >
      <Mini part={match} />
      <span>
        <strong>
          <b style:color={familyColors[match.family]}>{match.family}</b>
          {match.name.replace(/ tank$/, '')}
        </strong>
        <small>
          Ø {match.diameter} m · {related.count}
          {match.family}
          {groups[match.slot].toLowerCase()}
        </small>
      </span>
      <Icon i={ArrowRight} size={16} />
    </button>
  {/if}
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
  .find {
    display: flex;
    gap: 6px;
  }
  .find .search {
    flex: 1;
    min-width: 0;
    margin-right: 0;
  }
  .search input {
    width: 100%;
  }
  b {
    font-weight: 600;
  }
  .related {
    border-top: var(--line);
    border-radius: 0;
    justify-content: flex-start;
    gap: 8px;
    text-align: left;
    min-height: 44px;
    padding: 0 6px;
  }
  .related span {
    flex: 1;
    font-size: 14px;
  }
  .related small {
    display: block;
    font-size: 12px;
    color: var(--ap-muted);
  }
  .related :global(svg:first-child) {
    height: 38px;
    width: 34px;
  }
  @media (max-width: 759px) {
    .find {
      margin-right: 40px;
    }
    .related span {
      font-size: 12px;
    }
    .related small {
      font-size: 11px;
    }
    .related :global(svg:first-child) {
      width: 24px;
      height: 30px;
    }
  }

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

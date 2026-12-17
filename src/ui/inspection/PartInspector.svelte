<script lang="ts">
  import { Link2, Unlink, X, Fuel, Wrench, Rows3, Trash2 } from 'lucide'
  import type { AppState } from '../../app/profile.ts'
  import { installedParts } from '../../vehicle/inspection.ts'
  import { projectPart } from '../../render/part-inspection.ts'
  import Icon from '../components/Icon.svelte'
  import { readings, kg, label, removal } from './model.ts'
  let { s }: { s: AppState } = $props()
  let width = $state(0),
    height = $state(0),
    w = $state(212),
    h = $state(160)
  let linked = $state<boolean>(),
    preview = $state<number>()
  const groups = [
    [Rows3, 'All'],
    [Fuel, 'Fuel'],
    [Wrench, 'Specs'],
  ] as const
  let group = $state<string>()
  const config = $derived(s.f?.hull ?? s.f?.config ?? s.config)
  const items = $derived(installedParts(config, s.f?.capsule ? 0 : s.f?.stages.length))
  const item = $derived(items.find((t) => t.key === s.partMenu))
  const mirror = $derived(
    linked ?? !items.some((t) => t.port != null && t.i === item?.i && t.j === item.j && t.fill !== item.fill),
  )
  const data = $derived(item && readings(item, items, config, s.f ?? undefined))
  const edit = $derived(s.view === 'build' && item?.port != null)
  const anchor = $derived(item && projectPart(item))
  const points = $derived(
    items
      .filter((t) => t === item || (edit && mirror && t.port != null && t.i === item?.i && t.j === item.j))
      .map(projectPart),
  )
  const clamp = (x: number, max: number) => Math.max(6, Math.min(max - 6, x))
  const x = $derived(anchor?.x ?? width / 2),
    y = $derived(anchor?.y ?? height / 2)
  const side = $derived(x + w + 38 < width || x > w + 38)
  const left = $derived(clamp(side ? (x + w + 38 < width ? x + 32 : x - w - 32) : x - w / 2, width - w))
  const top = $derived(clamp(side ? y - h / 2 : y + h + 38 < height ? y + 32 : y - h - 32, height - h))
  const tab = $derived(
    !data?.full
      ? 'All'
      : (group ??
          (data && data.full && (data.routes.length > 4 || height < 340 || w > 260) ? 'Fuel' : 'All')),
  )
</script>

<div class="inspectionLayer" bind:clientWidth={width} bind:clientHeight={height}>
  {#if item && data}
    {#if anchor}
      <svg width="100%" height="100%" aria-hidden="true">
        <line x1={x} y1={y} x2={left + clamp(x - left, w)} y2={top + clamp(y - top, h)} />
        {#each points as point}{#if point}<circle cx={point.x} cy={point.y} r="7" />{/if}{/each}
      </svg>
    {/if}
    <section
      class="partInspector"
      aria-label="Part inspection"
      bind:offsetWidth={w}
      bind:offsetHeight={h}
      style:left={left + 'px'}
      style:top={top + 'px'}
    >
      <div class="partTitle">
        <select id="installedPart" aria-label="Installed part" title={item.part.info}>
          {#each items as t, k}<option value={t.key} selected={t === item}>
              {label(t)}{t.port == null ? ' · #' + (k + 1) : ''}
            </option>{/each}
        </select>
        {#if edit && item.copies > 1}
          <button
            class="scope"
            aria-pressed={mirror}
            title={mirror ? 'Edit all matching tanks' : 'Edit only this tank'}
            aria-label="Apply to symmetry copies"
            onclick={() => (linked = !mirror)}
          >
            <Icon i={mirror ? Link2 : Unlink} size={14} />×{mirror ? item.copies : 1}
          </button>
        {/if}
        <button data-do="closeInspection" title="Close · Esc" aria-label="Close inspection">
          <Icon i={X} size={15} />
        </button>
      </div>
      {#if data.full}
        <div class="tabs" role="group" aria-label="Reading groups">
          {#each groups as [icon, name]}
            <button title={name} aria-label={name} aria-pressed={tab === name} onclick={() => (group = name)}>
              <Icon i={icon} size={13} />
            </button>
          {/each}
        </div>
      {/if}
      <div class="partRows">
        {#if data.full && tab !== 'Specs'}
          {@const percent = preview ?? Math.round((data.fuel / data.full) * 100)}
          <div class="reading propellant"><span>Propellant</span><b>{percent}%</b></div>
          {#if edit}
            <input
              id="partFill"
              type="range"
              aria-label="Initial propellant percentage"
              min="0"
              max="100"
              step="1"
              value={percent}
              data-scope={mirror ? 'all' : 'one'}
              oninput={(e) => (preview = +e.currentTarget.value)}
              onchange={() => (preview = undefined)}
            />
          {:else}
            <meter min="0" max={data.full} value={data.fuel} aria-label="Propellant"></meter>
          {/if}
          <div class="reading">
            <span>{kg(preview == null ? data.fuel : (data.full * preview) / 100)}</span><b>
              / {kg(data.full)}
            </b>
          </div>
        {/if}
        {#each [...(tab === 'Specs' ? [] : data.routes), ...(tab === 'Fuel' ? [] : data.specs)] as [key, value, hint]}
          <div class="reading" title={hint}><span>{key}</span><b>{value}</b></div>
        {/each}
      </div>
      {#if s.view === 'build'}
        {@const remove = removal(item, items)}
        <button class="removePart" data-do={remove.action}>
          <Icon i={Trash2} size={14} />{remove.label}
        </button>
      {/if}
    </section>
  {/if}
</div>

<style>
  :global(#hud) > .inspectionLayer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 36;
    overflow: hidden;
    color: var(--ap-accent);
  }
  svg {
    stroke: currentColor;
    stroke-width: 1.4;
    fill: #11203755;
    filter: drop-shadow(0 1px 2px #07101b);
  }
  .partInspector {
    position: absolute;
    pointer-events: auto;
    width: min(17.67em, calc(100% - 12px));
    box-sizing: border-box;
    max-height: calc(100% - 12px);
    display: flex;
    flex-direction: column;
    font: 500 calc(12px * var(--ap-scale))/1.4 var(--ap-font);
    color: var(--ap-text);
    border: 1px solid var(--ap-line);
    border-radius: 9px;
    background: var(--ap-panel);
    box-shadow: 0 5px 22px #02081480;
    overflow: hidden;
  }
  .partTitle,
  .tabs,
  button,
  .reading {
    display: flex;
    align-items: center;
  }
  .partTitle {
    background: var(--ap-raised);
    padding: 2px 4px;
    gap: 2px;
  }
  button,
  select {
    font: inherit;
    color: inherit;
    min-height: 25px;
    margin: 0;
    padding: 0 4px;
    border: 0;
    border-radius: 5px;
    cursor: pointer;
    background: transparent;
  }
  select {
    min-width: 0;
    flex: 1;
    font-weight: 700;
    background: var(--ap-raised);
  }
  button {
    justify-content: center;
    min-width: 25px;
    gap: 3px;
  }
  button[aria-pressed='true'],
  button:hover {
    background: var(--ap-selected);
    color: var(--ap-accent);
  }
  .tabs {
    padding: 2px 7px;
    border-bottom: 1px solid var(--ap-line);
  }
  .tabs button {
    flex: 1;
    min-height: 20px;
  }
  .removePart {
    border-top: 1px solid var(--ap-line);
    border-radius: 0;
    min-height: 32px;
    color: #ffb1a1;
    gap: 6px;
  }
  .removePart:hover {
    background: #49252c;
    color: var(--ap-text);
  }
  .partRows {
    padding: 5px 10px 7px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .reading {
    justify-content: space-between;
    gap: 5px;
    color: var(--ap-muted);
    min-height: 1.42em;
  }
  b {
    font: 500 0.93em var(--ap-mono);
    color: var(--ap-text);
    white-space: nowrap;
  }
  .propellant,
  .propellant b {
    color: var(--ap-ready);
  }
  meter,
  input {
    display: block;
    accent-color: var(--ap-ready);
    width: 100%;
    margin: 0;
    height: 17px;
    cursor: pointer;
  }
  meter {
    height: 10px;
    cursor: default;
  }
  @media (pointer: coarse) {
    button,
    .removePart,
    .tabs button,
    select,
    input {
      min-height: 44px;
    }
    button {
      min-width: 44px;
    }
    .partInspector {
      width: min(245px, calc(100% - 12px));
    }
  }
</style>

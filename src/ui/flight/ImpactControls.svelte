<script lang="ts">
  import {
    impactControls,
    impactDefaults,
    impactKeys,
    type ImpactSettings,
  } from '../../flight/impact-settings.ts'
  let {
    value = impactDefaults,
    shared,
    downloadHistory,
    tune,
    count,
  }: {
    shared: boolean
    downloadHistory: () => void
    value?: ImpactSettings
    tune: (value: ImpactSettings) => void
    count: number
  } = $props()
  let draft = $state.raw<ImpactSettings>()
</script>

<details>
  <summary>Impact physics · {count} detached</summary>
  <p>Developer mode · All flights in this system stay off the Atlas.</p>
  {#if !shared}<button type="button" onclick={downloadHistory}>Download recent local replays</button>{/if}
  {#each impactKeys as key}
    {@const control = impactControls[key]}
    {@const current = (draft ?? value)[key]}
    <label>
      {control.label}
      <input
        type="range"
        min={control.min}
        max={control.max}
        step={control.step}
        value={current}
        oninput={(e) => (draft = { ...value, [key]: e.currentTarget.valueAsNumber })}
        onchange={(e) => {
          tune({ ...value, [key]: e.currentTarget.valueAsNumber })
          draft = undefined
        }}
        onblur={() => (draft = undefined)}
      />
      <output>{current.toFixed(control.step >= 1 ? 0 : 2)}</output>
    </label>
  {/each}
  <button type="button" onclick={() => tune(impactDefaults)}>Reset impact defaults</button>
</details>

<style>
  details {
    border-block: 1px solid #ffffff26;
    margin: 6px 0;
    padding: 7px 0;
  }
  summary {
    cursor: pointer;
    color: var(--ap-accent);
    font-weight: 600;
  }
  p {
    font-size: 12px;
    margin: 6px 0;
    opacity: 0.8;
  }
  label {
    display: grid;
    grid-template-columns: 110px 1fr 37px;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    min-height: 28px;
  }
  input {
    width: 100%;
    min-width: 0;
    accent-color: var(--ap-accent);
    margin: 0;
  }
  output {
    font: 12px var(--mono);
    text-align: right;
  }
  button {
    width: 100%;
    margin-top: 5px;
    font-size: 12px;
  }
</style>

<script lang="ts">
  let {
    label,
    value = $bindable(),
    min = 0,
    max = 100,
    step = 1,
    unit = '%',
    disabled = false,
  }: {
    label: string
    value: number
    min?: number
    max?: number
    step?: number
    unit?: string
    disabled?: boolean
  } = $props()
  const id = $props.id()
</script>

<div class="range">
  <label for={id}>{label}</label>
  <output for={id}>{value}{unit}</output>
  <input {id} type="range" {min} {max} {step} {disabled} bind:value aria-valuetext={value + unit} />
</div>

<style>
  .range {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    min-width: 0;
    gap: 0 var(--ap-gap);
  }
  label {
    font: inherit;
    font-weight: 600;
  }
  output {
    font: 1em var(--ap-mono);
    font-variant-numeric: tabular-nums;
    color: var(--ap-accent);
  }
  input {
    grid-column: 1 / -1;
    margin: 0;
    width: 100%;
    min-width: 0;
    min-height: max(var(--ap-target), 2.5em);
    accent-color: var(--ap-accent);
    cursor: pointer;
    font: inherit;
  }
  input:disabled {
    cursor: default;
    opacity: 0.6;
  }
</style>

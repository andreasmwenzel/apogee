<script lang="ts" generics="Value extends string">
  let {
    label,
    choices,
    value = $bindable(),
    disabled = false,
  }: {
    label: string
    choices: readonly Value[]
    value: Value
    disabled?: boolean
  } = $props()
  const name = $props.id()
</script>

<div role="radiogroup" aria-label={label}>
  {#each choices as option (option)}
    <label>
      <input type="radio" {name} {disabled} bind:group={value} value={option} />
      <span>{option}</span>
    </label>
  {/each}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25em;
    padding: 0.25em;
    background: var(--ap-space);
    border: 1px solid var(--ap-line);
    border-radius: var(--ap-radius);
  }
  label {
    position: relative;
    display: grid;
    flex: 1 1 auto;
    min-width: 0;
    cursor: pointer;
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }
  span {
    display: grid;
    place-items: center;
    font: inherit;
    font-weight: 600;
    color: var(--ap-muted);
    padding: 0.35em 0.65em;
    text-align: center;
    border-radius: calc(var(--ap-radius) - 0.2em);
    min-height: max(var(--ap-target), 2.55em);
    box-sizing: border-box;
  }
  input:hover + span {
    color: var(--ap-text);
    background: var(--ap-panel);
  }
  input:checked + span {
    color: var(--ap-accent);
    background: var(--ap-selected);
    box-shadow: inset 0 0 0 1px var(--ap-accent);
  }
  input:focus-visible + span {
    outline: 3px solid var(--ap-text);
    outline-offset: 1px;
  }
  input:disabled {
    cursor: default;
  }
  input:disabled + span {
    opacity: 0.6;
  }
</style>

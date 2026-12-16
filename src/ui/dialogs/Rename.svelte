<script lang="ts">
  import { onMount } from 'svelte'
  let { name, save }: { name: string; save: (name: string) => void } = $props()
  let input: HTMLInputElement
  onMount(() => input.select())
</script>

<form
  onsubmit={(event) => {
    event.preventDefault()
    save(input.value.trim() || name)
  }}
>
  <input aria-label="Vehicle name" required maxlength="22" value={name} bind:this={input} />
  <button class="primary wide">Save name</button>
</form>

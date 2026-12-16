<script lang="ts">
  import '@fontsource-variable/inter-tight'
  import '@fontsource-variable/orbitron'
  import '@fontsource/space-mono/400.css'
  import '../../../src/ui/kit/tokens.css'
  import '../lib/style.css'
  import Session from '../lib/Session.svelte'
  import type { LayoutProps } from './$types'

  let { data, children }: LayoutProps = $props()
</script>

{#if data.session}
  {#key data.session.view}
    <Session {...data.session}>{@render children()}</Session>
  {/key}
{:else}
  {@render children()}
{/if}

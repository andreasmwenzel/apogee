<script lang="ts" generics="Props extends Record<string, unknown>">
  import type { Component } from 'svelte'
  let { screen: Screen, read }: { screen: Component<Props>; read: () => Props } = $props()
</script>

<Screen {...read()} />

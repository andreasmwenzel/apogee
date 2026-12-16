<script lang="ts" generics="Props extends Record<string, unknown>">
  import type { Component } from 'svelte'
  import { X } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    title,
    id,
    screen: Screen,
    props,
  }: {
    title: string
    id: string
    screen: Component<Props>
    props: Props
  } = $props()
</script>

{#if title}
  <div class="title">
    <h2>{title}</h2>
    <ActionButton a="close" i={X} label="Close" size={20} />
  </div>
{/if}
{#if id}
  <div {id}><Screen {...props} /></div>
{:else}
  <Screen {...props} />
{/if}

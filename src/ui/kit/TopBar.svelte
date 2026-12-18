<script lang="ts">
  import type { Snippet } from 'svelte'
  let { children }: { children: Snippet } = $props()
</script>

<!-- The one top-right bar shared by every game view and the hosted pages. Groups inside
     carry a .segment class so a divider separates them. -->
<div class="topbar">{@render children()}</div>

<style>
  .topbar {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: 39px;
    padding: 3px;
    color: #e6f1fa;
    background: linear-gradient(180deg, #172330ed, #080f19e6);
    border: 1px solid #bdd6ea40;
    border-radius: 6px;
    box-shadow:
      0 3px 7px #0003,
      inset 0 1px #fff1;
    pointer-events: auto;
  }
  .topbar :global(.segment) {
    display: flex;
    align-items: center;
  }
  .topbar :global(.segment + .segment) {
    margin-left: 3px;
    padding-left: 3px;
    border-left: 1px solid #bdd6ea40;
  }
  .topbar :global(button) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0;
    min-width: 34px;
    height: 31px;
    padding: 0 8px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: inherit;
    font-size: 0;
    cursor: pointer;
  }
  .topbar :global(button:hover) {
    color: var(--ap-accent);
    background: #ffffff23;
  }
  .topbar :global(svg) {
    width: 17px;
    height: 17px;
  }
  @media (max-width: 759px) {
    .topbar {
      height: 35px;
      padding: 2px;
    }
    .topbar :global(.segment + .segment) {
      margin-left: 2px;
      padding-left: 2px;
    }
    .topbar :global(button) {
      min-width: 30px;
      padding: 0 4px;
    }
  }
  @media (max-width: 365px) {
    .topbar :global(button) {
      min-width: 28px;
      padding: 0 2px;
    }
  }
</style>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import { Copy, ChevronDown, LogOut, Orbit, Settings, Settings2, X } from 'lucide'
  import Icon from '../components/Icon.svelte'
  let {
    pilot,
    friendCode,
    system,
    named = false,
    settings = false,
    leave = false,
    preferences,
  }: {
    pilot: string
    friendCode?: string
    // The open solar system, shown under the pilot's name.
    system?: string
    // Show the name beside the initial where the bar has room.
    named?: boolean
    // Game actions handled by the global data-do dispatcher.
    settings?: boolean
    leave?: boolean
    // Edit preferences in place. Without it the game opens its own dialog.
    preferences?: Snippet
  } = $props()
  let copyStatus = $state('')
  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      copyStatus = 'Copied'
    } catch {
      copyStatus = 'Select to copy'
    }
  }
  let panel: HTMLElement
  let editing = $state(false)
  const hide = () => panel.hidePopover()
  function handleKey(event: KeyboardEvent) {
    // Let Escape dismiss the popover without changing views or pausing flight.
    if (panel.matches(':popover-open')) event.stopPropagation()
  }
</script>

<svelte:window onkeydowncapture={handleKey} />

<button class="pilot" class:named aria-label={'Pilot menu · ' + pilot} popovertarget="pilot-menu">
  <b>{pilot.slice(0, 1)}</b>
  {#if named}<span>{pilot}</span><Icon i={ChevronDown} size={15} />{/if}
</button>
<div
  id="pilot-menu"
  popover="auto"
  class:editing
  bind:this={panel}
  ontoggle={(event) => {
    if (event.newState === 'closed') {
      editing = false
      copyStatus = ''
    }
  }}
>
  {#if editing && preferences}
    <div class="heading">
      <strong>Account & preferences</strong>
      <button
        class="close"
        aria-label="Close preferences"
        popovertarget="pilot-menu"
        popovertargetaction="hide"
      >
        <Icon i={X} />
      </button>
    </div>
    {@render preferences()}
  {:else}
    <strong>{pilot}</strong>
    {#if system}<small>{system}</small>{/if}
    {#if friendCode}
      <button class="copy" aria-label="Copy friend code" onclick={() => friendCode && copyCode(friendCode)}>
        <Icon i={Copy} /><span>
          {copyStatus || 'Friend code'}<code>{friendCode.match(/.{4}/g)?.join('-')}</code>
        </span>
      </button>
    {/if}
    {#if settings}<button data-do="settings" onclick={hide}><Icon i={Settings} />Settings</button>{/if}
    {#if preferences}
      <button onclick={() => (editing = true)}><Icon i={Settings2} />Account & preferences</button>
    {:else}
      <button data-do="pilotAccount" onclick={hide}><Icon i={Settings2} />Account & preferences</button>
    {/if}
    <div class="exits" class:both={leave}>
      {#if leave}
        <button data-do="leaveSystem" onclick={hide}><Icon i={Orbit} />Leave system</button>
      {/if}
      <form action="/logout" method="post">
        <button><Icon i={LogOut} />Sign out</button>
      </form>
    </div>
  {/if}
</div>

<style>
  .pilot {
    position: relative;
  }
  /* Reach a 44 px target toward the empty edge of the screen. */
  .pilot::after {
    content: '';
    position: absolute;
    right: 0;
    top: 50%;
    translate: 0 -50%;
    width: 44px;
    height: 44px;
  }
  .pilot.named {
    gap: 7px;
    font-size: 15px;
    font-weight: 600;
  }
  .pilot span {
    max-width: 28vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pilot b {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    font-size: 13px;
    text-transform: uppercase;
    color: #081426;
    background: var(--ap-accent);
  }
  #pilot-menu {
    position: fixed;
    inset: var(--pilot-menu-top, 60px) var(--pilot-menu-right, 16px) auto auto;
    margin: 0;
    width: min(278px, 94vw);
    max-height: calc(100dvh - 70px);
    box-sizing: border-box;
    padding: 6px;
    overflow: auto;
    color: white;
    background: linear-gradient(135deg, #14253a, #081321);
    border: 1px solid #d8ecff2e;
    border-radius: 9px;
    box-shadow: 0 10px 30px #0006;
    pointer-events: auto;
  }
  #pilot-menu.editing {
    width: min(340px, 90vw);
    padding: 12px 16px 16px;
  }
  #pilot-menu > :is(strong, small) {
    display: block;
    margin: 6px 10px;
    overflow-wrap: anywhere;
  }
  #pilot-menu > small {
    color: #b4c9de;
    margin-bottom: 12px;
  }
  #pilot-menu button {
    display: flex;
    align-items: center;
    justify-content: start;
    gap: 9px;
    width: 100%;
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: #edf5ff;
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  #pilot-menu button:hover {
    background: var(--ap-selected);
  }
  .copy span {
    text-align: start;
  }
  .copy code {
    display: block;
    user-select: all;
    font-size: 13px;
    color: var(--ap-accent);
  }
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }
  #pilot-menu .close {
    width: 44px;
    justify-content: center;
  }
  .exits {
    display: grid;
    border-top: 1px solid #d8ecff2e;
    padding-top: 5px;
    margin-top: 5px;
  }
  .exits.both {
    grid-template-columns: 1.25fr 1fr;
  }
  .exits.both form {
    border-left: 1px solid #d8ecff2e;
  }
  form {
    margin: 0;
  }
  #pilot-menu .exits button {
    justify-content: center;
    white-space: normal;
    gap: 7px;
    color: var(--ap-accent);
  }
  #pilot-menu .exits form button {
    color: #ffc390;
  }
</style>

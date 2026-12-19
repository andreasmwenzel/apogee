<script lang="ts">
  import type { ConvexClient } from 'convex/browser'
  import { MessageCircle, Orbit, X, BellOff, ChevronRight, UserRound } from 'lucide'
  import type { ChatApi, Channel } from '../../hosted/api.ts'
  import Icon from '../components/Icon.svelte'
  import ChatThread from './ChatThread.svelte'

  let { client, system, chat }: { client: ConvexClient; system?: string; chat: ChatApi } = $props()
  let panel: HTMLElement
  let list = $state<Channel[]>()
  let failed = $state(false)
  let open = $state(false)
  let selected = $state('')
  const drafts = $state<Record<string, string>>({})
  const active = $derived(list?.find((c) => c.id === selected))
  const unread = $derived(list?.some((c) => c.unread && !c.muted))
  $effect(() =>
    client.onUpdate(
      chat.channels,
      system ? { system } : {},
      (data) => {
        list = data
        failed = false
        if (!data.some((c) => c.id === selected)) selected = ''
      },
      () => {
        failed = true
        list = undefined
      },
    ),
  )
  $effect(() => {
    function message(event: Event) {
      if (event instanceof CustomEvent && typeof event.detail === 'string') {
        selected = event.detail
        panel.showPopover()
      }
    }
    window.addEventListener('apogee-chat', message)
    return () => window.removeEventListener('apogee-chat', message)
  })
</script>

<button
  type="button"
  class="launcher"
  class:unread
  title={unread ? 'Unread messages' : 'Chat'}
  aria-label="Chat"
  aria-expanded={open}
  popovertarget="chat"
>
  <Icon i={MessageCircle} size={18} />
  {#if unread}<span aria-label="Unread messages"></span>{/if}
</button>
<div
  id="chat"
  data-chat
  bind:this={panel}
  popover="auto"
  ontoggle={() => (open = panel.matches(':popover-open'))}
>
  {#if open}
    <button type="button" class="close" aria-label="Close chat" onclick={() => panel.hidePopover()}>
      <Icon i={X} />
    </button>
    {#if active}
      {#key active.id}
        <ChatThread {client} {chat} channel={active} {drafts} back={() => (selected = '')} />
      {/key}
    {:else}
      <strong>Chat</strong>
      <div class="contacts">
        {#if failed}<p role="alert">Chat unavailable. Reopen after reconnecting.</p>
        {:else if !list}<p>Connecting…</p>
        {:else}
          {#each list as c (c.id)}
            <button type="button" class="contact" onclick={() => (selected = c.id)}>
              <i><Icon i={c.system ? Orbit : UserRound} /></i>
              <span><small>{c.system ? 'System chat' : 'Direct message'}</small><bdi>{c.name}</bdi></span>
              {#if c.muted}<Icon i={BellOff} size={14} />{:else if c.unread}<em aria-label="Unread"></em>{/if}
              <Icon i={ChevronRight} size={16} />
            </button>
          {:else}
            <p>Add a friend or join a multiplayer system to chat.</p>
          {/each}
        {/if}
      </div>
      <footer>Messages expire after 30 days.</footer>
    {/if}
  {/if}
</div>

<style>
  .launcher,
  #chat {
    position: fixed;
    inset: auto max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) auto;
    z-index: 18;
    color: #ecf5ff;
    background: linear-gradient(145deg, #132b42, #081425);
    border: 1px solid #44617c;
    box-shadow: 0 6px 24px #0005;
  }
  .launcher,
  #chat button {
    font: inherit;
    min-height: 34px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    color: #d3e5f7;
  }
  .launcher {
    width: 36px;
    height: 36px;
    border-radius: 50%;
  }
  :global(body.cinema) .launcher {
    display: none;
  }
  :global(body:has(.flightDeck)) .launcher {
    right: calc(var(--edge) + 192px);
    bottom: var(--edge);
  }
  @media (max-width: 999px) {
    :global(body:has([data-chat]) .buildBottom) {
      right: 58px;
    }
    :global(body:has(.flightDeck)) .launcher {
      right: var(--edge);
      bottom: 152px;
    }
  }
  @media (max-width: 440px) {
    :global(body:has([data-chat]) .buildBottom .primary) {
      font-size: 0;
      gap: 0;
      min-width: 42px;
    }
  }
  .launcher:hover,
  .launcher.unread {
    border-color: var(--ap-accent);
    color: var(--ap-accent);
  }
  .launcher span,
  em {
    display: block;
    width: 9px;
    height: 9px;
    background: var(--ap-accent);
    border-radius: 50%;
  }
  .launcher span {
    position: absolute;
    top: -1px;
    right: 0;
    box-shadow: 0 0 0 2px #0b1929;
  }
  #chat {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
    border-radius: 15px;
    width: min(336px, 100vw - 24px);
    max-height: calc(100dvh - 24px);
    font-size: 15px;
    text-align: left;
    line-height: 1.4;
    overflow: hidden;
    box-shadow: 0 16px 56px #0009;
  }
  #chat:popover-open {
    display: flex;
    flex-direction: column;
  }
  #chat button {
    border: 0;
    background: none;
    border-radius: 8px;
  }
  #chat button:hover {
    background: #83c7ff1c;
    color: white;
  }
  #chat button:focus-visible,
  .launcher:focus-visible {
    outline: 2px solid var(--ap-accent);
    outline-offset: -2px;
  }
  #chat .close {
    position: absolute;
    right: 9px;
    top: 10px;
    width: 34px;
  }
  strong {
    padding: 15px 18px;
    font-size: 18px;
  }
  .contacts {
    overflow: auto;
    overscroll-behavior: contain;
    max-height: min(45dvh, 310px);
    padding: 5px 8px;
    border-block: 1px solid #95bbdf30;
  }
  #chat .contact {
    padding: 9px;
    width: 100%;
    gap: 11px;
    text-align: left;
  }
  i {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    background: #86cfff18;
    color: var(--ap-accent);
    border-radius: 50%;
  }
  #chat :global(small) {
    font-family: inherit;
    text-transform: none;
    letter-spacing: normal;
  }
  .contact span {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small,
  footer,
  p {
    display: block;
    color: #a7bdd4;
    font-size: 13px;
    font-weight: 450;
  }
  p,
  footer {
    padding: 12px 16px;
    margin: 0;
  }
  @media (pointer: coarse) {
    .launcher::before {
      content: '';
      position: absolute;
      inset: -5px;
    }
  }
</style>

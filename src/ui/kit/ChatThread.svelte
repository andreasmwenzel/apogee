<script lang="ts">
  import { onMount, tick } from 'svelte'
  import type { ConvexClient } from 'convex/browser'
  import { Bell, BellOff, ChevronLeft, Send } from 'lucide'
  import type { ChatApi, Channel, Message } from '../../hosted/api.ts'
  import Icon from '../components/Icon.svelte'

  let {
    client,
    chat,
    channel,
    back,
    drafts,
  }: {
    client: ConvexClient
    chat: ChatApi
    channel: Channel
    back: () => void
    drafts: Record<string, string>
  } = $props()
  const id = $derived(channel.id)
  let log: HTMLElement
  let field: HTMLTextAreaElement
  let messages = $state.raw<Message[]>([])
  let ready = $state(false)
  let more = $state(false)
  let loading = $state(false)
  let bottom = $state(true)
  let pending = $state(false)
  let error = $state('')
  let retry: { text: string; nonce: string } | undefined
  let seen = 0
  const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
  function time(at: number) {
    const date = new Date(at)
    const day =
      date.toDateString() === new Date().toDateString()
        ? ''
        : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · '
    return day + clock.format(date)
  }
  function read() {
    const last = messages.at(-1)
    if (!last || last.mine || document.hidden || !bottom || last.at <= seen) return
    seen = last.at
    void client.mutation(chat.mark, { id, seen }).catch(() => (seen = 0))
  }
  function latest() {
    if (!log) return
    log.scrollTop = log.scrollHeight
    bottom = true
    read()
  }
  function scroll() {
    bottom = log.scrollHeight - log.scrollTop - log.clientHeight < 16
    read()
  }
  onMount(() => {
    if (matchMedia('(pointer:fine)').matches) field.focus()
    const stop = client.onUpdate(
      chat.history,
      { id },
      (page) => {
        if (!page) {
          messages = []
          ready = false
          error = 'Chat unavailable.'
          return
        }
        const follow = bottom
        // Keep older pages while the live window advances. Reset after a long disconnect.
        const first = page.messages[0]
        const overlap = first ? messages.findIndex((m) => m.id === first.id) : -1
        if (overlap <= 0) more = page.more
        messages = [...messages.slice(0, Math.max(0, overlap)), ...page.messages]
        ready = true
        if (follow) void tick().then(latest)
      },
      () => {
        messages = []
        ready = false
        error = 'Could not load messages.'
      },
    )
    const timer = setInterval(() => {
      const cutoff = Date.now() - 30 * 86400000
      if (messages[0]?.at <= cutoff) messages = messages.filter((m) => m.at > cutoff)
    }, 1000)
    document.addEventListener('visibilitychange', read)
    return () => {
      stop()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
    }
  })
  async function earlier() {
    loading = true
    try {
      const page = await client.query(chat.history, { id, before: messages[0]?.at })
      if (!page || !log) return
      const height = log.scrollHeight
      messages = [...page.messages, ...messages]
      more = page.more
      await tick()
      if (log) log.scrollTop += log.scrollHeight - height
    } catch {
      error = 'Could not load earlier messages.'
    } finally {
      loading = false
    }
  }
  async function submit() {
    const text = drafts[id]?.trim()
    if (!text || pending || !ready) return
    pending = true
    error = ''
    if (retry?.text !== text) retry = { text, nonce: crypto.randomUUID() }
    try {
      error = (await client.mutation(chat.send, { id, ...retry })) ?? ''
      if (!error) {
        if (drafts[id]?.trim() === text) drafts[id] = ''
        retry = undefined
        latest()
      }
    } catch {
      error = 'Could not confirm delivery. Try again.'
    } finally {
      pending = false
    }
  }
</script>

<div class="heading">
  <button type="button" aria-label="Back to chats" onclick={back}><Icon i={ChevronLeft} /></button>
  <div><small>{channel.system ? 'System chat' : 'Direct message'}</small><bdi>{channel.name}</bdi></div>
  <button
    type="button"
    title={channel.muted ? 'Unmute chat' : 'Mute chat'}
    aria-label={channel.muted ? 'Unmute chat' : 'Mute chat'}
    onclick={() =>
      client
        .mutation(chat.mark, { id, muted: !channel.muted })
        .catch(() => (error = 'Could not update notifications.'))}
  >
    <Icon i={channel.muted ? BellOff : Bell} size={16} />
  </button>
</div>
<small class="note">
  {channel.system
    ? 'Anyone joining this system can see the last 30 days.'
    : 'Private · Messages expire after 30 days.'}
</small>
<div class="log" bind:this={log} role="log" aria-label="Messages" onscroll={scroll}>
  {#if more}<button class="earlier" type="button" disabled={loading} onclick={earlier}>
      Earlier messages
    </button>{/if}
  {#each messages as m (m.id)}
    <div class="line" class:mine={m.mine}>
      <small>
        <bdi>{m.mine ? 'You' : m.name}</bdi> <time title={new Date(m.at).toLocaleString()}>{time(m.at)}</time>
      </small>
      <div dir="auto">{m.body}</div>
    </div>
  {:else}
    <p>{ready ? 'No messages yet.' : error ? '' : 'Loading…'}</p>
  {/each}
</div>
{#if !bottom}<button type="button" class="earlier" onclick={latest}>Latest messages ↓</button>{/if}
{#if error}<p role="alert">{error}</p>{/if}
<div class="composer">
  <textarea
    rows="1"
    maxlength="500"
    aria-label="Message"
    placeholder={channel.system ? 'Message the system…' : 'Send a message…'}
    bind:this={field}
    value={drafts[id] ?? ''}
    oninput={(e) => (drafts[id] = e.currentTarget.value)}
    onkeydown={(e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        if (!e.repeat) void submit()
      }
    }}></textarea>
  {#if drafts[id]?.length > 450}<small>{500 - drafts[id].length}</small>{/if}
  <button
    type="button"
    aria-label="Send message"
    disabled={!ready || pending || !drafts[id]?.trim()}
    onclick={() => {
      field.focus()
      void submit()
    }}
  >
    <Icon i={Send} size={17} />
  </button>
</div>

<style>
  .heading,
  .composer {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px;
  }
  .heading {
    padding-right: 48px;
  }
  .heading div {
    flex: 1;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-weight: 620;
  }
  small {
    display: block;
    font-size: 12px;
    font-weight: 450;
    color: #a9c1d9;
  }
  button {
    display: grid;
    place-items: center;
    width: 34px;
    min-height: 34px;
    cursor: pointer;
    border: none;
    border-radius: 8px;
    background: none;
    color: #d3e5f7;
    padding: 0;
    font: inherit;
  }
  button:hover {
    background: #83c7ff1c;
    color: white;
  }
  button:focus-visible {
    outline: 2px solid var(--ap-accent);
  }
  .note {
    padding: 0 14px 10px;
    border-bottom: 1px solid #9dbdd32b;
  }
  .log {
    height: clamp(54px, 100dvh - 225px, 300px);
    overflow: auto;
    overscroll-behavior: contain;
    overflow-anchor: none;
    user-select: text;
    padding: 0 15px;
    background: #020a1644;
  }
  .line {
    margin: 12px 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .line small {
    display: flex;
    align-items: baseline;
    gap: 7px;
    margin-bottom: 2px;
  }
  .line bdi {
    color: var(--ap-accent);
    font-weight: 650;
    font-size: 13px;
  }
  .mine bdi {
    color: #d1deec;
  }
  time {
    flex: none;
    font-size: 11px;
  }
  .earlier {
    width: 100%;
    font-size: 13px;
    color: var(--ap-accent);
  }
  p {
    margin: 12px;
    text-align: center;
    color: #a9c1d9;
    font-size: 14px;
  }
  [role='alert'] {
    color: #ffbd99;
  }
  .composer {
    border-top: 1px solid #9dbdd32b;
  }
  textarea {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    field-sizing: content;
    max-height: min(85px, 22dvh);
    resize: none;
    border: 1px solid #47637b;
    background: #071425;
    color: #f1f8ff;
    font: inherit;
    border-radius: 9px;
    padding: 8px 10px;
  }
  textarea:focus {
    outline: none;
    border-color: var(--ap-accent);
  }
  textarea::placeholder {
    color: #95abc2;
  }
  .composer button {
    color: var(--ap-accent);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
</style>

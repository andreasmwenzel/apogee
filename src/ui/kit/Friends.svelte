<script lang="ts">
  import { untrack } from 'svelte'
  import type { Friends, FriendAction } from '../../hosted/api.ts'
  import { visitSystem } from '../../hosted/visit-target.ts'
  import { UserPlus, Copy, Ellipsis } from 'lucide'
  import Icon from '../components/Icon.svelte'

  let {
    data,
    manage,
    lookup,
    run,
    beforeVisit,
  }: {
    data?: Friends
    lookup: (code: string) => Promise<string | null>
    manage: (action: FriendAction) => Promise<boolean>
    run?: string
    beforeVisit?: () => Promise<string | undefined>
  } = $props()
  let adding = $state(false)
  let code = $state('')
  let menu = $state('')
  let now = $state(Date.now())
  let preview = $state('')
  let found = $state(false)
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000)
    return () => clearInterval(timer)
  })
  $effect(() => {
    const value = code
    preview = ''
    found = false
    if (!adding || value.replace(/[\s-]/g, '').length !== 12) return
    let stale = false
    untrack(() => lookup(value))
      .then((name) => {
        if (stale) return
        found = !!name
        preview = name || 'No pilot found. Check the code.'
      })
      .catch(() => {
        if (!stale) preview = 'Could not look up this code.'
      })
    return () => {
      stale = true
    }
  })
  const people = $derived(data?.people.filter((p) => p.accepted || p.expires > now) ?? [])
  let message = $state('')
  let busy = $state(false)
  async function act(action: FriendAction) {
    if (busy) return
    busy = true
    message = ''
    try {
      if (!(await manage(action))) {
        message =
          action.type === 'add'
            ? 'Check the code or your existing requests.'
            : 'This action is no longer available.'
        return
      }
      if (action.type === 'add') {
        code = ''
        adding = false
        message = ''
      }
      if (action.type === 'invite') message = 'Invitation sent'
      menu = ''
    } catch {
      message = 'Could not update Friends. Try again.'
    } finally {
      busy = false
    }
  }
  async function join(id: string) {
    if (busy) return
    busy = true
    try {
      const reason = await beforeVisit?.()
      if (reason) {
        message = reason
        return
      }
      visitSystem(id)
    } catch {
      message = 'Could not open this system.'
    } finally {
      busy = false
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      message = 'Friend code copied'
    } catch {
      message = 'Select the code to copy it.'
    }
  }
</script>

<section class="friends" aria-label="Friends list">
  <div class="line">
    <strong>Friends · {data?.people.filter((p) => p.accepted).length ?? 0}</strong>
    <button
      type="button"
      aria-expanded={adding}
      onclick={() => {
        adding = !adding
        message = ''
      }}
    >
      <Icon i={UserPlus} size={16} />Add friend
    </button>
  </div>
  {#if adding}
    <div class="line">
      <span>Your code</span>
      {#if data?.code}
        {@const mine = data.code}
        <code>{mine.match(/.{4}/g)?.join('-')}</code>
        <button type="button" aria-label="Copy friend code" onclick={() => copy(mine)}>
          <Icon i={Copy} size={16} />
        </button>
      {/if}
    </div>
    <form
      onsubmit={(e) => {
        e.preventDefault()
        void act({ type: 'add', code })
      }}
    >
      <input
        aria-label="Friend code"
        placeholder="Friend code"
        maxlength="18"
        autocomplete="off"
        bind:value={code}
      />
      <button type="submit" class="positive" disabled={busy || !found}> Send request </button>
    </form>
    {#if preview}<small role="status">{preview}</small>{/if}
  {/if}
  {#if message}<div role="status">{message}</div>{/if}
  {#if !data}
    <small>Loading friends…</small>
  {:else}
    {#each people as person (person.id)}
      <div class="person">
        <div class="line">
          <b class="initial">{person.name.slice(0, 1)}</b>
          <div class="who">
            <strong>{person.name}</strong>
            {#if !person.accepted}<small>
                {person.sent ? 'Friend request sent' : 'Wants to be friends'}
              </small>{/if}
          </div>
          {#if person.accepted}
            {#if person.systems.some((s) => s.invited && s.invited > now)}<small>Invited you</small>{/if}
            <button
              type="button"
              aria-label={person.name + ' actions'}
              aria-expanded={menu === person.id}
              onclick={() => (menu = menu === person.id ? '' : person.id)}
            >
              <Icon i={Ellipsis} size={17} />
            </button>
          {:else}
            {#if !person.sent}<button
                type="button"
                class="positive"
                disabled={busy}
                onclick={() => act({ type: 'accept', id: person.id })}
              >
                Accept
              </button>{/if}
            <button type="button" disabled={busy} onclick={() => act({ type: 'remove', id: person.id })}>
              {person.sent ? 'Cancel' : 'Decline'}
            </button>
          {/if}
        </div>
        {#if menu === person.id}
          <div class="actions">
            {#if run}
              <button
                type="button"
                disabled={busy}
                onclick={() => run && act({ type: 'invite', id: person.id, run })}
              >
                Invite
              </button>
            {/if}
            {#each person.systems.filter((s) => s.shared || (s.until ?? 0) > now) as system (system.id)}
              {@const invited = system.invited && system.invited > now}
              <div class="line">
                <div class="who">
                  <strong>{system.name}</strong><small>
                    {system.shared ? 'Shared' : 'Personal'}{invited ? ' · Invited you' : ''}
                  </small>
                </div>
                <button type="button" disabled={busy} class="positive" onclick={() => join(system.id)}>
                  {system.shared || invited ? 'Join' : 'Ask to join'}
                </button>
              </div>
            {/each}
            <button type="button" disabled={busy} onclick={() => act({ type: 'remove', id: person.id })}>
              Remove friend
            </button>
          </div>
        {/if}
      </div>
    {:else}
      <small>Add a friend with their code to fly together.</small>
    {/each}
  {/if}
</section>

<style>
  .friends {
    display: grid;
    gap: 10px;
    color: var(--ap-text, #edf6ff);
    font-size: 15px;
    line-height: 1.35;
    text-align: left;
    min-width: 0;
  }
  .line,
  form {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .person {
    border-top: 1px solid var(--ap-line, #395268);
    padding-top: 9px;
    min-width: 0;
  }
  .initial {
    display: grid;
    place-items: center;
    height: 30px;
    width: 30px;
    border-radius: 50%;
    background: var(--ap-accent);
    color: var(--ap-space);
    flex: none;
  }
  .who {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    font-size: 13px;
    color: var(--ap-muted, #aec1d4);
  }
  .person:has(.actions) {
    position: relative;
    z-index: 1;
  }
  .actions {
    position: absolute;
    right: 0;
    top: 100%;
    width: min(290px, 100%);
    margin-top: 4px;
    box-sizing: border-box;
    padding: 10px;
    display: grid;
    gap: 8px;
    border-radius: 9px;
    background: #0b1a2d;
    border: 1px solid #48617b;
    box-shadow: 0 12px 28px #0009;
  }
  .friends:has(.actions) {
    padding-bottom: 6px;
  }
  .person:last-child .actions {
    position: relative;
    top: auto;
    margin-left: auto;
  }
  .actions button:last-child:not(.positive) {
    color: #ffc390;
  }

  code {
    user-select: all;
    font-size: 13px;
    letter-spacing: 0.04em;
  }
  input,
  button {
    border: 1px solid var(--ap-line, #395268);
    padding: 6px 10px;
    border-radius: 7px;
    font-size: 14px;
    min-height: 36px;
    color: inherit;
  }
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
    background: var(--ap-raised, #172a40);
    font-weight: 600;
  }
  input {
    flex: 1;
    width: 0;
    min-width: 0;
    background: var(--ap-space, #07131d);
  }
  button:hover {
    border-color: var(--ap-accent);
  }
  button:disabled {
    opacity: 0.55;
  }
  .positive {
    background: var(--ap-accent);
    color: var(--ap-space);
  }
  [role='status'] {
    color: var(--ap-accent);
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>

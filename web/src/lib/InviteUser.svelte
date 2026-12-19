<script lang="ts">
  import { useConvexClient } from 'convex-svelte'
  import { MailPlus } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'
  import { invite, type UserDirectory } from '../../../src/hosted/api.ts'

  let { configured, invitations }: Pick<UserDirectory, 'configured' | 'invitations'> = $props()
  const client = useConvexClient()
  let email = $state('')
  let busy = $state(false)
  let feedback = $state<{ success: boolean; message: string }>()
  let now = $state(Date.now())
  $effect(() => {
    const next = Math.min(...pending.map((item) => item.expires))
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => (now = Date.now()), Math.max(0, next - Date.now()))
    return () => clearTimeout(timer)
  })
  const pending = $derived(invitations.filter((item) => item.expires > now))
  const failures = {
    denied: 'Admin access required.',
    invalid: 'Enter a valid email address.',
    member: 'This user already has an account.',
    pending: 'An invitation is already pending for this address.',
    failed: 'Could not confirm delivery. Check the address and existing accounts before trying again.',
  }

  async function send(event: SubmitEvent) {
    event.preventDefault()
    if (busy || !configured) return
    busy = true
    feedback = undefined
    try {
      const result = await client.action(invite, { email })
      if (result === 'sent') {
        feedback = { success: true, message: 'Invitation sent to ' + email.trim() + '.' }
        email = ''
      } else feedback = { success: false, message: failures[result] }
    } catch {
      feedback = { success: false, message: failures.failed }
    } finally {
      busy = false
    }
  }
</script>

<h2>Invite a user</h2>
<form onsubmit={send}>
  <label for="email">Email address</label>
  <input
    id="email"
    type="email"
    autocomplete="off"
    required
    maxlength="254"
    bind:value={email}
    oninput={() => (feedback = undefined)}
    disabled={busy || !configured}
  />
  <button class="primary" disabled={busy || !configured || !email.trim()}>
    <Icon i={MailPlus} />{busy ? 'Sending…' : 'Send invitation'}
  </button>
  {#if !configured}
    <p>Email invitations are unavailable in this environment.</p>
  {:else}
    <p>Invitations expire in 7 days. New users join as players.</p>
  {/if}
  {#if feedback}<p role={feedback.success ? 'status' : 'alert'}>{feedback.message}</p>{/if}
</form>
{#if pending.length}
  <h3>Pending invitations</h3>
  <ul>
    {#each pending as item (item.email)}
      <li>
        {item.email}<span>
          {item.sent ? 'Expires ' + new Date(item.expires).toLocaleDateString() : 'Sending…'}
        </span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  form p:not([role]),
  span {
    font-size: 0.9rem;
    color: var(--muted);
  }
  span {
    display: block;
    margin-top: 0.15rem;
  }
  li {
    border-top: 1px solid var(--line);
  }
  h2 {
    font-size: 1.3rem;
    margin: 0 0 1.1rem;
  }
  input {
    display: block;
    width: 100%;
    margin: 0.4rem 0 0.75rem;
    padding: 0.65rem;
    background: #040d1d;
    border: 1px solid #58718e;
    border-radius: 0.45rem;
  }
  button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    justify-content: center;
    width: 100%;
  }
  form p {
    margin-top: 0.75rem;
  }
  form [role='status'] {
    text-transform: none;
    font-family: inherit;
    letter-spacing: normal;
    color: var(--accent);
  }
  h3 {
    font-size: 1rem;
    margin: 1.6rem 0 0.6rem;
  }
  ul {
    padding: 0;
    list-style: none;
    margin: 0;
  }
  li {
    padding: 0.7rem 0;
  }
</style>

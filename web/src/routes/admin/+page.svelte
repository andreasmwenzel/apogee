<script lang="ts">
  import { useConvexClient, useQuery } from 'convex-svelte'
  import { ArrowLeft, MailPlus } from 'lucide'
  import Icon from '../../../../src/ui/components/Icon.svelte'
  import { invite, users } from '../../../../src/hosted/api.ts'

  const client = useConvexClient()
  const directory = useQuery(users, {})
  let email = $state('')
  let busy = $state(false)
  let error = $state('')
  let confirmation = $state('')
  let now = $state(Date.now())
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 15000)
    return () => clearInterval(timer)
  })
  const pending = $derived(directory.data?.invitations.filter((item) => item.expires > now) ?? [])
  const failures = {
    denied: 'Admin access required.',
    invalid: 'Enter a valid email address.',
    member: 'This user already has an account.',
    pending: 'An invitation is already pending for this address.',
    failed: 'Could not confirm delivery. Check pending invitations before trying again.',
  }

  async function send(event: SubmitEvent) {
    event.preventDefault()
    if (busy || !directory.data?.configured) return
    busy = true
    confirmation = error = ''
    try {
      const result = await client.action(invite, { email })
      if (result === 'sent') {
        confirmation = 'Invitation sent to ' + email.trim() + '.'
        email = ''
      } else error = failures[result]
    } catch {
      error = failures.failed
    } finally {
      busy = false
    }
  }
</script>

<svelte:head><title>Users · Admin · Apogee</title></svelte:head>
<a class="quiet" href="/systems"><Icon i={ArrowLeft} /> Solar systems</a>
{#if directory.error}
  <p role="alert">Could not load users.</p>
{:else if directory.data === null}
  <p role="alert">Admin access required.</p>
{:else if !directory.data}
  <p role="status">Loading users…</p>
{:else}
  <h1>Users</h1>
  <div class="directory">
    <section aria-label="Users">
      <table>
        <thead><tr><th>User</th><th>Role</th><th title="Solar systems owned">Systems</th></tr></thead>
        <tbody>
          {#each directory.data.users as user (user.id)}
            <tr>
              <th scope="row">
                {user.displayName}{#if user.email}<span>{user.email}</span>{/if}
              </th>
              <td class:admin={user.role === 'admin'}>{user.role === 'admin' ? 'Admin' : 'Player'}</td>
              <td>{user.systems}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
    <section class="invites">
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
          disabled={busy || !directory.data.configured}
        />
        <button class="primary" disabled={busy || !directory.data.configured || !email.trim()}>
          <Icon i={MailPlus} />{busy ? 'Sending…' : 'Send invitation'}
        </button>
        {#if !directory.data.configured}
          <p>Email invitations are unavailable in this environment.</p>
        {:else}
          <p>Invitations expire in 7 days. New users join as players.</p>
        {/if}
        {#if error}<p role="alert">{error}</p>{/if}
        {#if confirmation}<p role="status">{confirmation}</p>{/if}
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
    </section>
  </div>
{/if}

<style>
  a,
  button {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
  }
  a {
    padding-left: 0;
    margin-bottom: 0.6rem;
    text-decoration: none;
  }
  a:hover,
  .admin {
    color: var(--accent);
  }
  .directory {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 34%);
    gap: clamp(1rem, 4vw, 3rem);
    align-items: start;
    margin: 1.6rem 0 4rem;
  }
  section {
    background: #081629ed;
    border: 1px solid var(--line);
    border-radius: 0.8rem;
    min-width: 0;
    overflow: hidden;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
  }
  th,
  td {
    padding: 0.95rem clamp(0.6rem, 1.6vw, 1.3rem);
  }
  th {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  thead,
  span,
  form p {
    font-size: 0.9rem;
    color: var(--muted);
  }
  thead {
    background: #11253c;
  }
  tbody tr,
  li {
    border-top: 1px solid var(--line);
  }
  th:last-child,
  td:last-child {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  span {
    display: block;
    font-weight: 400;
    margin-top: 0.15rem;
  }
  .invites {
    padding: clamp(1rem, 2vw, 1.5rem);
    overflow-wrap: anywhere;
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
  @media (max-width: 760px) {
    .directory {
      grid-template-columns: minmax(0, 1fr);
    }
    .invites {
      grid-row: 1;
    }
  }
</style>

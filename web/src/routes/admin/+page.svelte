<script lang="ts">
  import { useQuery } from 'convex-svelte'
  import { ArrowLeft } from 'lucide'
  import Icon from '../../../../src/ui/components/Icon.svelte'
  import { users } from '../../../../src/hosted/api.ts'
  import InviteUser from '../../lib/InviteUser.svelte'

  const directory = useQuery(users, {})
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
      <InviteUser configured={directory.data.configured} invitations={directory.data.invitations} />
    </section>
  </div>
{/if}

<style>
  a {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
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
  }
  th[scope='row'] {
    overflow-wrap: anywhere;
  }
  thead,
  span {
    font-size: 0.9rem;
    color: var(--muted);
  }
  thead {
    background: #11253c;
  }
  tbody tr {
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
  @media (max-width: 760px) {
    .directory {
      grid-template-columns: minmax(0, 1fr);
    }
    .invites {
      grid-row: 1;
    }
  }
</style>

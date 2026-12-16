<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
  let {
    invite,
    publicRoom,
    label,
    join,
  }: { invite: string; publicRoom: boolean; label: string; join: (room: string) => void } = $props()
  let code = $state('')
  let link = $state<HTMLInputElement>()
  let copied = $state<{ url: string; message: string }>()
  async function copyInvite() {
    const url = invite
    try {
      await navigator.clipboard.writeText(url)
      copied = { url, message: 'Link copied' }
    } catch {
      if (invite !== url) return
      link?.select()
      copied = { url, message: 'Copy the selected link' }
    }
  }
</script>

<p id="roomStatus">{label}</p>
<p>
  Open the System Map to follow other pilots in green. Your ship appears in a stable orbit with the engines
  off. Each pilot controls their own clock.
</p>
<p>
  Earn 15 science together. Match orbital periods within 1% around the same world. Try the same target
  altitude in Flight plan.
</p>
{#if location.protocol === 'file:'}
  <p>Open Apogee through the game server to fly with friends. This offline copy works solo.</p>
{:else}
  <h3>Invite a pilot</h3>
  <p>Anyone with this link can join your room at the same planet scale.</p>
  <input bind:this={link} readonly aria-label="Invite link" value={invite} />
  <ActionButton onclick={copyInvite} label="Copy invite link" class="primary wide" disabled={!invite}>
    {copied?.url === invite ? copied.message : 'Copy invite link'}
  </ActionButton>
  <h3>Switch rooms</h3>
  <form
    onsubmit={(e) => {
      e.preventDefault()
      join(code)
    }}
  >
    <input
      bind:value={code}
      required
      aria-label="Room code"
      placeholder="Enter a room code"
      maxlength="32"
      pattern="[a-zA-Z0-9_\-]+"
      title="Use letters, digits, hyphens or underscores"
    />
    <button class="soft">Join</button>
  </form>
  <div class="choices">
    <ActionButton a="newRoom">Create room</ActionButton><ActionButton
      a="publicRoom"
      label="Join public room"
      disabled={publicRoom}
    >
      Public room
    </ActionButton>
  </div>
{/if}

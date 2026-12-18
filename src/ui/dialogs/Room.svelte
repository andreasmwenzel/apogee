<script lang="ts">
  import Research from '../research/Research.svelte'
  import type { SharedStatus } from '../../cooperative/protocol.ts'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    career,
    local,
    invite,
    shared,
    flying,
    node,
    publicRoom,
    label,
    join,
  }: {
    career: boolean
    local: boolean
    shared?: SharedStatus
    flying?: boolean
    node?: boolean
    invite: string
    publicRoom: boolean
    label: string
    join: (room: string) => void
  } = $props()
  function createMission() {
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
    const url = new URL('/index.html', location.href)
    url.searchParams.set('mission', key)
    if (career) url.hash = 'career'
    location.assign(url)
  }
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
{#if shared}
  <p>Terra · Pad {shared.pad} · {shared.rate}× · {shared.reason || 'Host controls time'}</p>
  {#if shared.authority}
    {@const a = shared.authority}
    <p>{a.frozen ? 'All ships paused' : a.saved ? 'Server connected' : 'Saving on server…'}</p>
    <p>
      {shared.host
        ? 'If you disconnect, all ships pause and the server saves.'
        : 'If you disconnect, your ship continues at its last throttle.'}
    </p>
    {#if a.lab && !a.warning}
      {#if shared.host}<Research crew s={{ lab: a.lab, f: null }} />
      {:else}<p>Career · Level {a.lab.level} · {a.lab.balance} science</p>{/if}
    {/if}
    {#if a.warning}
      <p role="alert">{a.warning.message}</p>
      <ActionButton a="crewConfirm" class="primary wide">Revert all ships</ActionButton>
      <ActionButton a="crewCancel" class="soft wide">Cancel</ActionButton>
    {:else}
      {#each a.ships as ship}
        <p>
          {ship.pilot} · {ship.name || 'On pad'}{a.online.includes(ship.seat)
            ? ''
            : ' · Offline'}{a.controlled === ship.seat ? ' · Host controls' : ''}
        </p>
        {#if shared.host && ship.seat !== 1 && ship.name && ship.seat !== a.controlled}
          <ActionButton a={'crewControl-' + ship.seat} class="soft wide">
            Take control of {ship.name}
          </ActionButton>
        {/if}
      {/each}
      {#if shared.host}
        {#if a.controlled !== 1}<ActionButton a="crewControl-1" class="soft wide">
            Hand back control
          </ActionButton>{/if}
        {#if a.launch}<ActionButton a="crewLaunchRestore" class="soft wide">
            Revert to launch
          </ActionButton>{/if}
        {#if a.segment}<ActionButton a="crewSegment" class="soft wide">
            Revert to segment start
          </ActionButton>{/if}
      {/if}
      {#if flying && (shared.host ? a.controlled === 1 : a.controlled !== a.own)}
        <ActionButton a="crewRetire" class="soft wide">Retire my ship and return to pad</ActionButton>
      {/if}
    {/if}
    <ActionButton a="leaveCrew" class="soft wide">Leave system</ActionButton>
  {:else}
    <p>Leaving removes your ship.</p>
    {#if !flying && shared.connected}
      <p>Join to let the host launch your rocket with the group. You can still launch alone from the pad.</p>
      <ActionButton a="crewReady" class="soft wide">
        {shared.ready ? 'Leave group launch' : 'Ready for group launch'}
      </ActionButton>
    {/if}
    {#if shared.host && shared.readyCount >= 2}
      <ActionButton a="crewLaunch" class="primary wide">
        Launch {shared.readyCount} ready rockets
      </ActionButton>
    {/if}
    {#each shared.pilots as pilot}<p class="crewPilot">{pilot}</p>{/each}
    {#if node}<ActionButton a="crewStop" class="soft wide">
        {shared.stop ? 'Cancel warp stop' : 'Stop warp at maneuver'}
      </ActionButton>{/if}
    {#if flying}<ActionButton a="crewRetire" class="soft wide">
        Retire my ship and return to pad
      </ActionButton>{/if}
  {/if}
{:else}
  {#if local && location.protocol !== 'file:'}<ActionButton onclick={createMission} class="primary wide">
      Start shared flight
    </ActionButton>
    <p>Fly together in a temporary Sandbox with one host clock. Each pilot brings their own rocket.</p>
    <h3>Orbit sharing</h3>{/if}
  <p>
    Open the System Map to follow other pilots in green. Your ship appears in a stable orbit with the engines
    off. Each pilot controls their own clock.
  </p>
  <p>Earn 15 science together. Match orbital periods within 1% around the same world.</p>{/if}
{#if location.protocol === 'file:'}
  <p>Open Apogee through the game server to fly with friends. This offline copy works solo.</p>
{:else if !shared?.authority || shared.host}
  <h3>Invite a pilot</h3>
  <p>
    {shared?.authority
      ? 'Only signed-in pilots with this link can join your crew.'
      : shared
        ? 'Anyone with access to this server and link can join. Your ready or launched design is visible to the crew.'
        : 'Anyone with this link can join your room.'}
  </p>
  <input bind:this={link} readonly aria-label="Invite link" value={invite} />
  <ActionButton onclick={copyInvite} label="Copy invite link" class="primary wide" disabled={!invite}>
    {copied?.url === invite ? copied.message : 'Copy invite link'}
  </ActionButton>
  {#if shared && !shared.authority}
    <ActionButton class="soft wide" onclick={() => location.assign('/index.html')}>
      Leave shared flight
    </ActionButton>
  {:else if !shared}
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
    </div>{/if}
{/if}

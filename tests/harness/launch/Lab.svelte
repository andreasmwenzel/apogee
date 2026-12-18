<script lang="ts">
  import '../../../src/ui/kit/tokens.css'
  import { onMount } from 'svelte'
  import { Prediction } from '../../../src/cooperative/prediction.ts'
  import { estimate, track, distance } from '../../../src/cooperative/model.ts'
  import { Samples } from '../../../src/cooperative/wire.ts'
  import { switches, type Switch, type LabUpdate } from './mission.ts'
  let packet = $state.raw<LabUpdate>()
  let samples = new Samples()
  let prediction = new Prediction()
  let own = $state.raw<typeof prediction.session.state.f>()
  let received = 0,
    leadMs = 0,
    sequence = 0
  const sent = new Map<number, number>()
  let correction = $state(0),
    ackMs = $state(0),
    delay = $state(0),
    clock = $state(0)
  let lead = $state(true)
  let disabled = $state<Switch[]>([])
  let status = $state('Connecting')
  let socket: WebSocket
  let steer = $state(0),
    throttle = $state(1)
  const labels = {
    noAirForces: 'Air forces',
    noFinResponse: 'Fin flex, damage and heat exchange',
    noEntryHeat: 'Atmospheric heating',
    noExternalHeat: 'Sunlight and planetary heating',
  }
  const host = $derived(packet && packet.host === packet.id)
  let tracks = $state.raw<ReturnType<typeof estimate>[]>([])
  let telemetry = $state.raw({ temperature: 285, drag: 0, q: 0 })
  let lastSend = 0,
    lastReceive = 0
  function send(cmd: object) {
    const text = JSON.stringify({ ...cmd, run: packet?.run })
    lastSend = Math.max(lastSend, performance.now() + delay / 2)
    setTimeout(() => {
      if (socket.readyState === 1) socket.send(text)
    }, lastSend - performance.now())
  }
  function control(type: 'steer' | 'throttle' | 'stage' | 'rate', value?: number) {
    const command = { type, value }
    if (!own || (type !== 'rate' && !prediction.apply(sequence + 1, command))) return
    sent.set(++sequence, performance.now())
    send({ seq: sequence, command })
  }
  function receive(msg: LabUpdate) {
    const now = performance.now()
    const reset = packet?.run !== msg.run
    if (reset) {
      sent.clear()
      sequence = msg.ack
      steer = correction = ackMs = 0
      disabled = switches.filter((k) => msg.options[k])
      samples = new Samples()
      prediction = new Prediction()
      prediction.experiment = msg.options
    }
    received = now
    leadMs = delay / 2 + (lead && msg.rate === 1 ? delay / 2 : 0)
    samples.receive(msg)
    packet = msg
    const at = sent.get(msg.ack)
    if (at !== undefined) ackMs = Math.round(now - at)
    for (const seq of sent.keys()) if (seq <= msg.ack) sent.delete(seq)
    if (msg.state && msg.tick - prediction.tick <= 30) prediction.advance(msg.tick)
    const previous = prediction.session.state.f
    prediction.receive(msg)
    own = prediction.session.state.f
    if (own && msg.state) {
      if (!prediction.outstanding) {
        throttle = own.throttle
        steer = prediction.session.state.steer
      }
      if (previous && previous.b.id === own.b.id && Math.abs(previous.t - own.t) < 0.001)
        correction = distance(previous, own)
    }
  }
  onMount(() => {
    socket = new WebSocket('ws://' + location.host + '/launch-lab')
    socket.onclose = () => {
      status = 'Disconnected or room full'
      packet = undefined
    }
    socket.onmessage = (event: MessageEvent<string>) => {
      const msg: LabUpdate = JSON.parse(event.data)
      lastReceive = Math.max(lastReceive, performance.now() + delay / 2)
      setTimeout(() => {
        if (socket.readyState === 1) receive(msg)
      }, lastReceive - performance.now())
    }
    const timer = setInterval(() => {
      if (!packet) return
      const elapsed = packet.run ? performance.now() - received : 0
      prediction.advance(prediction.target(packet.tick, packet.run ? elapsed + leadMs : 0, packet.rate))
      clock = prediction.tick / 60
      if (own) telemetry = { temperature: own.temperature, drag: own.drag, q: own.q }
      tracks = [...samples.current.values()].map((t) =>
        own && t.id === packet?.id
          ? estimate(track({ ...t, f: own }), own.t)
          : estimate(t, prediction.tick / 60, samples.previous.get(t.id), elapsed),
      )
    }, 1000 / 60)
    return () => {
      clearInterval(timer)
      socket.close()
    }
  })
</script>

<main class="ap-surface">
  <header>
    <strong>APOGEE <span>/ LAUNCH LAB</span></strong>
    {#if packet}<b>P{packet.id} {host ? '· HOST' : ''}</b><span>
        T+ {clock.toFixed(1)} s · {packet.rate}×
      </span>{/if}
  </header>
  {#if packet}
    <p>
      {packet.reason ||
        (packet.run
          ? 'Shared flight · ' + tracks.length + ' pilots'
          : 'Open this URL in up to eight tabs, then launch together.')}
    </p>
    {#if packet.run && own}
      <p>
        Hull {Math.round(telemetry.temperature)} K · Drag {Math.round(telemetry.drag)} N · Dynamic pressure {(
          telemetry.q / 1000
        ).toFixed(1)} kPa · {switches
          .filter((k) => packet?.options[k])
          .map((k) => labels[k] + ' off')
          .join(' · ') || 'Full physics'}
      </p>
    {/if}
    <section>
      {#each tracks as t (t.id)}
        {@const alt = Math.hypot(t.x, t.y, t.z) - (own?.bodies[t.body].R ?? 0)}
        <article class:mine={t.id === packet.id}>
          <b>P{t.id}{t.id === packet.id ? ' · YOU' : ''}</b> <span>{Math.round(alt)} m</span>
          <div class="lane">
            <div
              class="craft"
              style:bottom={Math.max(
                0,
                Math.min(
                  88,
                  (alt /
                    Math.max(
                      100,
                      ...tracks.map((s) => Math.hypot(s.x, s.y, s.z) - (own?.bodies[s.body].R ?? 0)),
                    )) *
                    88,
                ),
              ) + '%'}
            >
              <svg
                viewBox="0 0 40 86"
                width="38"
                aria-hidden="true"
                style:transform={'rotate(' + t.pitch + 'rad)'}
              >
                <path fill="currentColor" d="M12 50V19L20 3L28 19V50L37 64H3Z" /><path
                  fill="var(--ap-panel)"
                  d="M12 27H28V36H12Z"
                />{#if t.status === 'Powered flight'}<path
                    fill="var(--ap-action)"
                    d="M14 66H26L20 85Z"
                  />{/if}
              </svg>
            </div>
          </div>
          {#if t.id !== packet.id && own && t.body === own.b.id}<span>
              {distance(t, own).toFixed(1)} m away
            </span>{/if}
          <small>{t.stale && t.t > 0 ? 'Stale' : t.status} · {t.stages} stages</small>
        </article>
      {/each}
    </section>
    {#if packet.run && own}
      <nav>
        <label>
          Throttle {Math.round(throttle * 100)}%
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            bind:value={throttle}
            onchange={() => control('throttle', throttle)}
          />
        </label>
        {#each [-1, 0, 1] as dir}<button
            aria-pressed={steer === dir}
            onclick={() => {
              steer = dir
              control('steer', steer)
            }}
          >
            {['Left', 'Neutral', 'Right'][dir + 1]}
          </button>{/each}
        <button onclick={() => control('stage')}>Stage</button>
        <button onclick={() => send({ kind: 'pause', enabled: !packet?.pauseAt })}>
          {packet.pauseAt ? 'Cancel warp stop' : 'Stop warp in 30 s'}
        </button>
      </nav>
    {/if}
    {#if host}
      <nav>
        <button class="launch" onclick={() => send({ kind: 'reset', orbit: false, disabled })}>
          {packet.run ? 'Restart launch' : 'Launch all'}
        </button>
        <button onclick={() => send({ kind: 'reset', orbit: true, disabled })}>Start formation</button>
        {#each [1, 2, 3, 4, 10] as rate}<button
            aria-pressed={packet.rate === rate}
            onclick={() => control('rate', rate)}
          >
            {rate}×
          </button>{/each}
      </nav>
    {/if}
    <details>
      <summary>Diagnostics · acknowledgment {ackMs} ms · last correction {correction.toFixed(2)} m</summary>
      <label>
        Added round trip <select bind:value={delay}>
          {#each [0, 20, 60, 150, 300] as ms}<option value={ms}>{ms} ms</option>{/each}
        </select>
      </label>
      <label><input type="checkbox" bind:checked={lead} /> Predict through uplink delay at 1×</label>
      {#if host}
        <p>Disable for everyone on the next launch or formation start</p>
        <nav>
          {#each switches as key}<label>
              <input type="checkbox" value={key} bind:group={disabled} />{labels[key]}
            </label>{/each}<button onclick={() => (disabled = [])}>Reset defaults</button>
        </nav>
      {/if}
    </details>
  {:else}<p>{status}</p>{/if}
</main>

<style>
  :global(body) {
    background: var(--ap-space);
    margin: 0;
  }
  main {
    max-width: 1120px;
    margin: auto;
    padding: 1vw 3vw;
  }
  header,
  nav,
  section {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin: 12px 0;
  }
  header {
    justify-content: space-between;
    letter-spacing: 0.1em;
  }
  span,
  small,
  p {
    color: var(--ap-muted);
  }
  section {
    align-items: flex-start;
    flex-wrap: nowrap;
    overflow: auto;
    background: linear-gradient(var(--ap-space), var(--ap-selected));
    padding: 14px;
    border-radius: 12px;
  }
  article {
    flex: 1;
    text-align: center;
    min-width: 98px;
    color: var(--ap-accent);
  }
  .mine {
    color: var(--ap-ready);
  }
  .lane {
    height: clamp(94px, 21vh, 340px);
    position: relative;
    margin: 86px auto 4px;
    border-bottom: 1px solid var(--ap-line);
  }
  .craft {
    position: absolute;
    width: 100%;
  }
  small,
  span {
    display: block;
    font: 13px var(--ap-mono);
  }
  button,
  select,
  details {
    background: var(--ap-panel);
    border: 1px solid var(--ap-line);
    border-radius: var(--ap-radius);
    padding: 10px;
    color: inherit;
    font: inherit;
  }
  button,
  select,
  summary {
    min-height: 44px;
    cursor: pointer;
  }
  button[aria-pressed='true'] {
    border-color: var(--ap-ready);
    color: var(--ap-ready);
  }
  .launch {
    background: var(--ap-action);
    color: var(--ap-space);
    font-weight: bold;
  }
  input {
    accent-color: var(--ap-ready);
    vertical-align: middle;
  }
</style>

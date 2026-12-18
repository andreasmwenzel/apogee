<script lang="ts">
  import '../../../src/ui/kit/tokens.css'
  import { onMount } from 'svelte'
  import { restoreFlight } from '../../../src/flight/session-state.ts'
  import { system } from '../../../src/flight/sim.ts'
  import {
    estimate,
    advance,
    apply,
    track,
    switches,
    distance,
    type Switch,
    type Input,
    type Pilot,
  } from '../../../src/cooperative/model.ts'
  import { Samples, type Packet, type Command } from '../../../src/cooperative/wire.ts'
  let packet = $state.raw<Packet>()
  let samples = new Samples()
  let own = $state.raw<Pilot>()
  let predictedTick = 0,
    received = 0,
    sequence = 0
  let pending: { at: number; tick: number; input: Input }[] = []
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
  function send(cmd: Command) {
    const text = JSON.stringify({ ...cmd, run: packet?.run })
    lastSend = Math.max(lastSend, performance.now() + delay / 2)
    setTimeout(() => {
      if (socket.readyState === 1) socket.send(text)
    }, lastSend - performance.now())
  }
  function control(stage = false) {
    const input = { seq: ++sequence, throttle, steer, stage }
    pending.push({ at: performance.now(), tick: predictedTick, input })
    if (own) apply(own, input)
    send({ kind: 'input', input })
  }
  function receive(msg: Packet) {
    const now = performance.now()
    const reset = packet?.run !== msg.run
    const changedRate = packet?.rate !== msg.rate
    if (reset) {
      pending = []
      sequence = 0
      steer = 0
      correction = 0
      ackMs = 0
      disabled = switches.filter((k) => msg.options[k])
    }
    // Predict to the likely arrival tick of a new input. Draw all ships
    // at that same instant to keep range measurements meaningful.
    received = now - delay / 2 - (lead && msg.rate === 1 ? delay / 2 : 0)
    if (reset) samples = new Samples()
    samples.receive(msg)
    packet = msg
    const ack = pending.find((p) => p.input.seq === msg.ack)
    if (ack) ackMs = Math.round(now - ack.at)
    pending = pending.filter((p) => p.input.seq > msg.ack)
    if (msg.state) {
      const previous = own
      const target = reset || changedRate ? msg.tick : Math.max(predictedTick, msg.tick)
      own = { id: msg.id, f: restoreFlight(msg.state, system()), steer: msg.steer, ack: msg.ack }
      predictedTick = msg.tick
      for (const item of pending) {
        while (predictedTick < Math.min(item.tick, target)) {
          advance(own, msg.options)
          predictedTick++
        }
        apply(own, item.input)
      }
      if (!pending.length) {
        throttle = own.f.throttle
        steer = own.steer
      }
      while (predictedTick < target) {
        advance(own, msg.options)
        predictedTick++
      }
      if (previous && !reset && msg.tick > 0 && previous.f.t < own.f.t && own.f.t - previous.f.t < 0.5) {
        for (let i = 0; i < 30 && previous.f.t + 0.001 < own.f.t; i++) advance(previous, msg.options)
      }
      if (previous && !reset && previous.f.b.id === own.f.b.id && Math.abs(previous.f.t - own.f.t) < 0.001)
        correction = distance(previous.f, own.f)
    }
  }
  onMount(() => {
    socket = new WebSocket('ws://' + location.host + '/launch-lab')
    socket.onclose = () => {
      status = 'Disconnected or room full'
      packet = undefined
    }
    socket.onmessage = (event: MessageEvent<string>) => {
      const msg: Packet = JSON.parse(event.data)
      lastReceive = Math.max(lastReceive, performance.now() + delay / 2)
      setTimeout(() => {
        if (socket.readyState === 1) receive(msg)
      }, lastReceive - performance.now())
    }
    const timer = setInterval(() => {
      if (!packet) return
      const elapsed = packet.run ? Math.min(500, performance.now() - received) : 0
      const target = packet.tick + Math.floor(elapsed * 0.06 * packet.rate)
      clock = target / 60
      if (own && target - predictedTick <= 600)
        while (predictedTick < target) {
          advance(own, packet.options)
          predictedTick++
        }
      if (own) telemetry = { temperature: own.f.temperature, drag: own.f.drag, q: own.f.q }
      tracks = [...samples.current.values()].map((t) =>
        own && t.id === packet?.id
          ? estimate(track(own), own.f.t)
          : estimate(
              t,
              packet?.run ? packet.tick / 60 + ((performance.now() - received) * packet.rate) / 1000 : t.t,
              samples.previous.get(t.id),
            ),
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
        {@const alt = Math.hypot(t.x, t.y, t.z) - (own?.f.bodies[t.body].R ?? 0)}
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
                      ...tracks.map((s) => Math.hypot(s.x, s.y, s.z) - (own?.f.bodies[s.body].R ?? 0)),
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
          {#if t.id !== packet.id && own && t.body === own.f.b.id}<span>
              {distance(t, own.f).toFixed(1)} m away
            </span>{/if}
          <small>{t.stale && t.t > 0 ? 'Stale' : t.status} · {t.stages} stages</small>
        </article>
      {/each}
    </section>
    {#if packet.run}
      <nav>
        <label>
          Throttle {Math.round(throttle * 100)}%
          <input type="range" min="0" max="1" step="0.05" bind:value={throttle} onchange={() => control()} />
        </label>
        {#each [-1, 0, 1] as dir}<button
            aria-pressed={steer === dir}
            onclick={() => {
              steer = dir
              control()
            }}
          >
            {['Left', 'Neutral', 'Right'][dir + 1]}
          </button>{/each}
        <button onclick={() => control(true)}>Stage</button>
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
            onclick={() => send({ kind: 'rate', value: rate })}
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

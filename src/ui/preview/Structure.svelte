<script lang="ts">
  import { systemModels } from '../../render/palette.ts'
  import { onMount } from 'svelte'
  import { draw, initScene, resize, startupImages, view } from '../../render/scene.ts'
  import { rig, cases, scenarios, lastFrame } from '../../../tests/harness/rig.ts'
  initScene(systemModels(null))
  const params = new URLSearchParams(location.search)
  const scenario = scenarios.find((key) => key === params.get('case')) ?? 'load'
  const { f, tick, sample } = rig(scenario)
  const scene = {
    bodies: f.bodies,
    selected: 2,
    config: f.config,
    site: 2,
    f,
    view: 'pad',
    camera: { azimuth: 0, tilt: 0, zoom: 1.45 },
  }
  const query = params.has('canvas') ? '?canvas&case=' : '?case='
  let frame = $state(0)
  let running = $state(false)
  let data = $state.raw(sample())
  let ready = $state(false)
  function advance(n: number) {
    for (let i = 0; i < n && frame < lastFrame && !f.end; i++) {
      tick()
      frame++
    }
    if (frame === lastFrame || f.end) running = false
    data = sample()
    draw(scene, f.t)
  }
  onMount(() => {
    let request = 0
    let alive = true
    async function start() {
      await Promise.all(startupImages(2).map((img) => img.decode()))
      if (!alive) return
      resize()
      advance(Math.min(lastFrame, Number(params.get('frame')) || 0))
      ready = true
      let last = 0
      function step(now: number) {
        if (running && now - last >= 1000 / 15) {
          advance(1)
          last = now
        }
        request = requestAnimationFrame(step)
      }
      request = requestAnimationFrame(step)
    }
    void start()
    return () => {
      alive = false
      cancelAnimationFrame(request)
    }
  })
  function layout() {
    if (ready) {
      resize()
      draw(scene, f.t)
    }
  }
</script>

<svelte:window onresize={layout} />
<main data-ready={ready}>
  <header>
    <div>
      <small>APOGEE / FLIGHT TESTS</small>
      <h1>{cases[scenario].name}</h1>
    </div>
    <div class="clock">
      <small>{view ? 'WebGL' : 'Canvas'} · {frame} / {lastFrame}</small>T+ {data.time.toFixed(3)} s
    </div>
  </header>
  <section>
    {#each data.fins as fin}
      <article class:failed={fin.lost != null}>
        <h2>{fin.side} fin <span>{fin.lost != null ? 'Detached' : fin.id}</span></h2>
        <p>Skin <b>{fin.temperature.toFixed(0)} K</b></p>
        <meter min="0" max="1000" value={fin.temperature}></meter>
        {#if fin.lost != null}<p>Root overload <b>{fin.lost.toFixed(3)} s</b></p>
        {:else}<p>Bend <b>{((fin.bend * 180) / Math.PI).toFixed(1)}°</b></p>
          <p>Damage <b>{(fin.damage * 100).toFixed(0)}%</b></p>{/if}
      </article>
    {/each}
  </section>
  <aside>
    <article>
      <h2>Fuel pump <span>{data.backup ? 'Dual feed' : 'Right feed'}</span></h2>
      <p>Bus <b>{data.volts.toFixed(0)} V</b></p>
      <p>Delivery <b>{(data.delivery * 100).toFixed(1)}%</b></p>
      <p>Thrust <b>{(data.thrust / 1000).toFixed(1)} kN</b></p>
      <p>Fuel used <b>{data.used.toFixed(1)} kg</b></p>
    </article>
    <article>
      <h2>Vehicle</h2>
      <p>Altitude <b>{(data.altitude / 1000).toFixed(2)} km</b></p>
      <p>Pressure <b>{(data.q / 1000).toFixed(1)} kPa</b></p>
      <p>Pitch rate <b>{((data.rate * 180) / Math.PI).toFixed(1)}°/s</b></p>
    </article>
  </aside>
  <footer>
    <nav>
      {#each Object.entries(cases) as [key, item]}<a class:active={scenario === key} href={query + key}>
          {item.name}
        </a>{/each}
    </nav>
    <nav>
      <button disabled={!ready || frame === lastFrame} onclick={() => (running = !running)}>
        {running ? 'Pause' : 'Run at ¼×'}
      </button>
      <button
        disabled={!ready || frame === lastFrame}
        onclick={() => {
          running = false
          advance(1)
        }}
      >
        Step
      </button>
      <a href={query + scenario}>Reset</a>
    </nav>
  </footer>
</main>

<style>
  :global(body) {
    margin: 0;
    background: var(--ap-space);
  }
  :global(canvas) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  main {
    position: relative;
    color: var(--ap-text);
    font: 16px var(--ap-font);
    margin: 0 auto;
    max-width: 1600px;
    padding: 24px;
    height: 100dvh;
    box-sizing: border-box;
  }
  header,
  footer,
  nav,
  h2,
  p {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  header {
    text-shadow: 0 1px 6px #030718;
  }
  small,
  h2 span {
    color: var(--ap-accent);
    font: 13px var(--ap-mono);
  }
  h1 {
    font-size: 28px;
    margin: 3px 0;
  }
  .clock {
    text-align: right;
    font: 22px var(--ap-mono);
  }
  small {
    display: block;
  }
  section,
  aside {
    position: absolute;
    top: 22%;
    width: 220px;
  }
  aside {
    right: 24px;
  }
  article,
  nav {
    background: #09182bef;
    border: 1px solid var(--ap-line);
    border-radius: 10px;
    padding: 14px;
    margin-bottom: 12px;
  }
  h2,
  p {
    font-size: 16px;
    margin: 0;
    gap: 4px;
  }
  h2 {
    margin-bottom: 10px;
  }
  p {
    font-size: 14px;
    color: var(--ap-muted);
    line-height: 1.95;
  }
  b {
    font: 14px var(--ap-mono);
    color: white;
  }
  meter {
    display: block;
    width: 100%;
    margin-bottom: 6px;
  }
  .failed {
    border-color: var(--ap-action);
  }
  .failed span,
  .failed b {
    color: #ff9966;
  }
  footer {
    position: absolute;
    bottom: 10px;
    left: 24px;
    right: 24px;
    gap: 10px;
    flex-wrap: wrap;
  }
  nav {
    gap: 4px;
    padding: 5px;
    flex-wrap: wrap;
  }
  a,
  button {
    border: 0;
    background: none;
    color: white;
    text-decoration: none;
    font: 600 15px var(--ap-font);
    padding: 0 12px;
    line-height: 44px;
    border-radius: 6px;
    cursor: pointer;
  }
  button:first-child,
  .active {
    background: var(--ap-selected);
    color: var(--ap-accent);
  }
  a:hover,
  button:hover {
    background: var(--ap-line);
  }
  @media (max-width: 750px) {
    main {
      padding: 10px;
    }
    section,
    aside {
      position: static;
      width: auto;
      display: flex;
      gap: 6px;
    }
    article {
      flex: 1;
      padding: 6px;
      margin: 3px 0;
    }
    h1 {
      font-size: 20px;
    }
    h2,
    p,
    b,
    h2 span,
    small {
      font-size: 12px;
    }
    footer {
      left: 10px;
      right: 10px;
      bottom: 4px;
      gap: 0;
    }
    nav {
      margin-bottom: 4px;
    }
    a,
    button {
      font-size: 12px;
      padding: 0 4px;
    }
    .clock {
      font-size: 15px;
    }
  }
</style>

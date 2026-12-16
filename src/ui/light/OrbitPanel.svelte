<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { Sun, Moon, Orbit, X, Focus } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { num, time } from '../components/model.ts'
  import { terraFlux, coordinates, sunlight } from '../../world/ephemeris.ts'
  import { forecast } from '../../world/forecast.ts'
  import { angle } from './model.ts'
  let { s }: { s: AppState } = $props()
  const f = $derived(s.f)
</script>

{#if s.lightPanel && f?.b.id}
  {@const geo = coordinates(f.b, f.t, f)}
  {@const light = sunlight(s.bodies, f.b, f.t, f)}
  {@const prediction = forecast(f)}
  {@const next = prediction && prediction.pieces.length > 1 ? prediction.pieces[0] : null}
  <div class="panel orbitPanel">
    <div class="title">
      <h2>{f.b.name}</h2>
      <ActionButton a="lighting" label="Close solar data" i={X} />
    </div>
    <div class="subpoint">
      {angle(geo.latitude)}
      {geo.latitude < 0 ? 'S' : 'N'} · {angle(geo.longitude)}{' '}
      {geo.longitude < 0 ? 'W' : 'E'}
    </div>
    <div class="lightReadout">
      <Icon i={light.visibility < 0.5 ? Moon : Sun} size={19} />
      <span>{light.occluder ? light.occluder.name + ' shadow' : 'Direct sunlight'}</span>
      <b>{num(light.visibility * 100)}%</b>
    </div>
    <div class="lightReadout">
      <Icon i={Sun} size={17} />
      Solar flux<b>{num(terraFlux * light.flux)} W/m²</b>
    </div>
    {#if prediction}
      <div class="orbitSegments" aria-label="Sunlight and shadow over the next orbit">
        {#each prediction.pieces as p}
          <i class={p.day ? 'day' : 'night'} style:width={((p.to - p.from) * 100) / prediction.duration + '%'}
          ></i>
        {/each}
      </div>
      <div class="stripLabels">
        <span>Now</span>
        <span>+{time(prediction.duration)}</span>
      </div>
      <div class="lightReadout">
        <Icon i={Orbit} size={17} />
        {next ? (next.day ? 'Eclipse in' : 'Sunrise in') : 'No change this orbit'}
        <b>{next ? time(Math.ceil(next.to)) : ''}</b>
      </div>
    {/if}
    <small>
      {prediction
        ? 'Gold shows direct sunlight if you coast for one orbit.'
        : 'Eclipse forecasts appear in a stable parking orbit.'}
    </small>
    {#if !f.landed && s.view === 'pad'}<ActionButton
        class="soft wide"
        a="faceSun"
        i={Focus}
        disabled={light.visibility < 0.01}
      >
        Look toward Sol
      </ActionButton>{/if}
  </div>
{/if}

<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { ChevronDown, ChevronUp, Sun, Moon } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { num } from '../components/model.ts'
  import { sunlight, launchSite, mapTime } from '../../world/ephemeris.ts'
  import { fixedPosition } from '../../flight/rotation.ts'
  import { clamp, rad } from '../../flight/sim.ts'
  import { times, nearestTime } from './model.ts'
  let { s }: { s: AppState } = $props()
</script>

{#if s.site === 2}
  {@const b = s.bodies[s.site]}
  {@const selected = nearestTime(b, s.offset, s.clock)}
  {@const t = mapTime(s)}
  {@const pad = launchSite(b, t)}
  {@const light = fixedPosition({ b, t, ...sunlight(s.bodies, b, t, pad) })}
  {@const h = Math.asin(clamp(light.y, -1, 1)) / rad}
  <div class={'conditions ' + (s.conditions ? 'open panel' : 'group')}>
    <ActionButton
      a="conditions"
      i={s.system || s.shared ? (h > 0 ? Sun : Moon) : selected[2]}
      aria-expanded={!!s.conditions}
      label="Launch conditions"
    >
      {s.system || s.shared ? 'Sunlight' : selected[1]}
      <Icon i={s.conditions ? ChevronUp : ChevronDown} size={15} />
    </ActionButton>
    {#if s.conditions}
      <div class="sunPath">
        <svg viewBox="0 -6 236 113" aria-hidden="true">
          <defs>
            <linearGradient id="arcLight">
              <stop stop-color="#e97744" />
              <stop offset=".5" stop-color="#ffdf9d" />
              <stop offset="1" stop-color="#e97744" />
            </linearGradient>
          </defs>
          <path d="M8 72 Q118 -58 228 72" stroke="url(#arcLight)" stroke-width="1.6" fill="none" />
          <path d="M8 72 H228" stroke="#94a9c3" stroke-dasharray="3 4" opacity=".5" />
          <g
            transform={'translate(' +
              (118 - 110 * light.x) +
              ' ' +
              (72 - (h >= 0 ? 65 : -23) * light.y * light.y) +
              ')'}
          >
            <circle r="11" fill="#ffe1aa" opacity=".15" />
            <circle r="5" fill="#ffdda0" />
          </g>
        </svg>
        <div>
          <span>Solar elevation</span>
          <strong>{num(h, 1)}°</strong>
        </div>
      </div>
      {#if !s.system && !s.shared}
        <div class="lightOptions">
          {#each times as [key, name, i]}
            <ActionButton a={'epoch-' + key} {i} aria-pressed={selected[0] === key}>
              {name}
            </ActionButton>
          {/each}
        </div>
        <small>
          Turns the planets around Sol so the pad reaches this hour now. Your launch site stays fixed on
          Terra.
        </small>
      {/if}
    {/if}
  </div>
{/if}

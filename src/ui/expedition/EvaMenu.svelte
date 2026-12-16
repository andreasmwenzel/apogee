<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import type { EvaMenu as Menu } from '../../app/profile.ts'
  import { X } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { num } from '../components/model.ts'
  import { terraSites } from '../../world/terra.ts'
  import { padVehicle } from '../../world/spaceport.ts'
  import { fieldTarget } from '../../world/survey.ts'
  import { nearbyActions, packFuel, packCapacity } from '../../flight/eva.ts'
  let { f, menu, actions }: { f: Flight; menu: Menu; actions: ReturnType<typeof nearbyActions> } = $props()
  const { id, x, y, inspect } = $derived(menu)
  const site = $derived(terraSites(f).find((site) => site.id === id))
  const home = $derived(id === 'home')
  const target = $derived(fieldTarget(f))
  const point = $derived(site ?? (home ? (target?.collected ? target : { x: 0, z: 0 }) : f.survey))
</script>

{#if point && f.walk}
  {@const distance = Math.hypot(point.x - f.walk.x, point.z - f.walk.z)}
  {@const name =
    site?.name ??
    (home ? (f.fieldTrip ? (padVehicle(f) ? 'Rocket' : 'Base camp') : 'Lander') : f.survey?.material)}
  {@const items = actions.filter((item) => item.id === id)}
  {@const found = site && f.findings?.includes(id)}
  {@const status = found
    ? 'Surveyed'
    : home && f.fieldTrip && packFuel(f.walk) === packCapacity
      ? 'RCS full'
      : f.walk.jump
        ? 'Land to interact'
        : home && f.fieldTrip
          ? 'Refill within 5 m'
          : home
            ? 'Move closer to board'
            : site
              ? 'Move within 4 m'
              : 'Move closer to sample'}
  {@const details = site
    ? found
      ? site.finding
      : { rock: 'Rock outcrop', relay: 'Telemetry station', grove: 'Cedar habitat' }[site.kind]
    : home
      ? f.fieldTrip
        ? 'Return here to refill your EVA pack.'
        : num(f.stages.reduce((v, s) => v + s.fuel, 0)) + ' kg main fuel · Boarding refills your pack.'
      : f.b.name + ' · ' + f.survey?.material + ' sample site'}
  {@const positioning = {
    left: 'clamp(8px, ' + (x - 92) + 'px, 100% - 192px)',
    ...(y > window.innerHeight / 2 ? { bottom: 'calc(100% - ' + (y - 10) + 'px)' } : { top: y + 10 + 'px' }),
  }}
  <div
    role="group"
    aria-label={name}
    class="evaMenu"
    style={Object.entries(positioning)
      .map(([key, value]) => key + ':' + value)
      .join(';')}
  >
    <div>
      <b>{name}</b>
      <ActionButton a="closeEvaMenu" i={X} size={15} label="Close actions" />
    </div>
    <small>
      {num(distance, 1)} m{#if !items.length}{' · ' + status}{/if}
    </small>
    {#each items as { action, label } (action)}
      <ActionButton a={action}>
        {label}
      </ActionButton>
    {/each}
    <ActionButton a="inspectEva" aria-expanded={!!inspect}>
      {inspect ? 'Hide details' : 'Inspect'}
    </ActionButton>
    {#if inspect}<p>{details}</p>{/if}
  </div>
{/if}

<script lang="ts">
  import { position } from '../../../src/flight/orbital-math.ts'
  import { planetImage } from '../../../src/render/worlds.ts'
  import { system, type Scale } from '../../../src/world/system.ts'

  let { scale, time = 0 }: { scale?: Scale; time?: number } = $props()
  const bodies = $derived(system(scale))
  let focus = $state(0)
  const center = $derived(bodies[focus])
  const inclination = 0.66

  const markers = $derived.by(() => {
    // Preserve each orbital angle, spacing the orbits out so inner worlds remain distinct.
    const largest = Math.max(...center.children.map((b) => b.R))
    const worlds = [center, ...center.children].map((body, i) => {
      const orbit = (210 * i) / center.children.length
      const point = position(body, time)
      const k = i ? orbit / body.D : 0
      const r = i ? 6 + 10 * Math.sqrt(body.R / largest) : 16
      return { body, orbit, r, x: point.x * k, y: -point.y * k * inclination }
    })
    // Try each side of a marker before placing a name over another world or label.
    const occupied = worlds.map(({ x, y, r }) => ({ x, y, w: r + 2, h: r + 2 }))
    return worlds.map((world) => {
      const { x, y, r, body } = world
      const w = body.name.length * 4.6
      const h = 10
      const dx = r + w + 4
      const dy = r + h + 4
      const candidates = [
        { x, y: y + dy },
        { x, y: y - dy },
        { x: x + dx, y },
        { x: x - dx, y },
      ]
      for (const gap of [dy, dy + 2 * h, dy + 4 * h]) {
        for (const offset of [w, -w, dx, -dx]) {
          candidates.push({ x: x + offset, y: y + gap }, { x: x + offset, y: y - gap })
        }
      }
      const label =
        candidates.find(
          (p) =>
            Math.abs(p.x) + w < 240 &&
            Math.abs(p.y) + h < 160 &&
            occupied.every((b) => Math.abs(b.x - p.x) >= w + b.w || Math.abs(b.y - p.y) >= h + b.h),
        ) ?? candidates[0]
      occupied.push({ ...label, w, h })
      return { ...world, label }
    })
  })
</script>

<div class="map">
  <select bind:value={focus} aria-label="Map focus">
    {#each bodies.filter((b) => b.children.length) as world (world.id)}
      <option value={world.id}>
        {world.name} · {world.children.length}
        {world.id === 0 ? 'planets' : world.children.length === 1 ? 'moon' : 'moons'}
      </option>
    {/each}
  </select>
  <svg
    viewBox="-240 -160 480 320"
    role="img"
    aria-label={center.name + ' orbital map · ' + center.children.map((b) => b.name).join(', ')}
  >
    {#each markers.slice(1) as { body, orbit } (body.id)}
      <ellipse rx={orbit} ry={orbit * inclination} />
    {/each}
    {#each markers as { body, r, x, y, label } (body.id)}
      <image
        class:sun={body.id === 0}
        href={planetImage(body)}
        x={x - r}
        y={y - r}
        width={2 * r}
        height={2 * r}
      />
      <text x={label.x} y={label.y} dy=".35em">{body.name}</text>
    {/each}
  </svg>
</div>

<style>
  .map {
    margin: 0 auto 0.75rem;
    max-width: 31rem;
  }
  select {
    min-height: var(--ap-target);
    border: 1px solid var(--line);
    border-radius: var(--ap-radius);
    background: #0b1729ed;
    color: inherit;
    padding: 0.45rem;
    font: 500 0.85rem var(--ap-font);
    cursor: pointer;
  }
  svg {
    display: block;
    width: 100%;
  }
  ellipse {
    stroke: #a2cfff75;
    stroke-width: 1;
    fill: none;
  }
  .sun {
    filter: drop-shadow(0 0 8px #ffc069) drop-shadow(0 0 20px #ff7d23ad);
  }
  text {
    font-size: 16px;
    font-weight: 550;
    text-anchor: middle;
    fill: white;
    stroke: #061122;
    stroke-width: 4;
    paint-order: stroke;
  }
</style>

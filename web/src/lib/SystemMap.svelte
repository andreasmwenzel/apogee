<script lang="ts">
  import { planetImage } from '../../../src/render/worlds.ts'
  import { positions } from '../../../src/world/ephemeris.ts'
  import { system, type Body, type Scale } from '../../../src/world/system.ts'

  let { scale, time = 0 }: { scale?: Scale; time?: number } = $props()
  const bodies = $derived(system(scale))
  const points = $derived(positions(bodies, time))
  const tilt = 0.72

  // Keep the flight map's orbital directions. Reserve enough room on each
  // schematic ring for the world and all its satellites, even at conjunction.
  function layout(body: Body, r: number) {
    const largest = Math.max(...body.children.map((child) => child.R))
    let extent = r / tilt
    const children = body.children.map((child) => {
      const size = Math.sqrt(child.R / largest)
      const marker: Marker = layout(child, body.parent === null ? 8 + 13 * size : 2.5 + 1.8 * size)
      const orbit = extent + marker.extent + (body.parent === null ? 6 : 1)
      extent = orbit + marker.extent
      const dx = points[child.id].x - points[body.id].x
      const dy = points[child.id].y - points[body.id].y
      const k = orbit / Math.hypot(dx, dy)
      return { marker, orbit, x: dx * k, y: -dy * k * tilt }
    })
    return { body, r, extent, children }
  }
  type Marker = {
    body: Body
    r: number
    extent: number
    children: { marker: Marker; orbit: number; x: number; y: number }[]
  }
  const root = $derived(layout(bodies[0], 23))
  const span = $derived(root.extent + 6)
</script>

{#snippet world(node: Marker)}
  <image
    class:sun={node.body.parent === null}
    href={planetImage(node.body)}
    x={-node.r}
    y={-node.r}
    width={2 * node.r}
    height={2 * node.r}
  />
  {#each node.children as { orbit }}
    <ellipse rx={orbit} ry={orbit * tilt} />
  {/each}
  {#each node.children as { marker, x, y } (marker.body.id)}
    <g transform={'translate(' + x + ' ' + y + ')'}>
      {@render world(marker)}
    </g>
  {/each}
{/snippet}

<svg
  viewBox={[-span, -span * tilt, 2 * span, 2 * span * tilt].join(' ')}
  role="img"
  aria-label={'System map · ' + bodies.map((b) => b.name).join(', ')}
>
  {@render world(root)}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    margin: 0 auto 0.75rem;
    max-width: 31rem;
  }
  ellipse {
    stroke: #a2cfff75;
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
    fill: none;
  }
  g ellipse {
    stroke: #b7d9ff55;
    stroke-width: 0.7;
  }
  .sun {
    filter: drop-shadow(0 0 12px #ffc069) drop-shadow(0 0 30px #ff7d23ad);
  }
</style>

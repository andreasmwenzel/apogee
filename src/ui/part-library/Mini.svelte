<script lang="ts">
  import type { Part } from '../../vehicle/parts.ts'
  import { X, HardDrive } from 'lucide'
  import Icon from '../components/Icon.svelte'
  import { canopyColor } from '../../render/canopies.ts'
  import { attachments } from './model.ts'
  let { part }: { part: Part } = $props()
  const i = $derived(part.index)
  const key = $derived(part.slot + i)
  const metallic = $derived('url(#metal' + key + ')')
  const dark = $derived('#253247')
  const trim = 'var(--trim-color)'
</script>

<svg width="43" height="46" viewBox="0 0 44 48" aria-hidden="true">
  <defs>
    <linearGradient id={'metal' + key}>
      <stop stop-color="#63738e" />
      <stop offset=".52" stop-color="#fbfaf1" />
      <stop offset="1" stop-color="#9aaabe" />
    </linearGradient>
  </defs>
  {#if part.id === 'pod-pioneer'}
    <path d="M14 9H30L39 38H5Z" fill={dark} stroke="#8193ae" />
    <path d="M15 5H29V12H15ZM6 38H38V43H6Z" fill={metallic} />
    <path d="M14 16H20V29H10ZM24 16H30L34 29H24Z" fill="#18496e" stroke="#cedce9" stroke-width="1.5" />
    <path d="M6 34H38V37H6ZM15 5H29V7H15Z" fill={trim} />
  {:else if part.slot === 'utility' && part.shape === 'rcs'}
    <path d="M16 3H28L25 14H19ZM16 45H28L25 34H19ZM2 18V30L14 27V21ZM42 18V30L30 27V21Z" fill={metallic} />
    <rect x="12" y="14" width="20" height="20" rx="4" fill={metallic} />
    <circle cx="22" cy="24" r="6" fill={dark} stroke={trim} stroke-width="3" />
  {:else if part.id === 'separator-inline-separator'}
    <ellipse cx="22" cy="27" rx="17" ry="8" fill="none" stroke={metallic} stroke-width="4" />
    <path d="M4 19V27Q22 42 40 27V19Q22 33 4 19" fill={dark} />
    <ellipse cx="22" cy="19" rx="17" ry="7" fill="none" stroke={metallic} stroke-width="4" />
    {#each [7, 14, 22, 30, 37] as x}
      <rect x={x - 2} y={29 - (x - 22) ** 2 * 0.026} width="4" height="5" rx="1" fill={trim} />
    {/each}
  {:else if part.slot === 'chute'}<g stroke="#ffe2be" stroke-width="1.2">
      <path d="M3 23Q5 3 22 3T41 23Z" fill={canopyColor(i, trim)} />
      <path d="M14 23Q15 5 22 3Q29 5 30 23Z" fill="#fff2d9" />
      <path d="M3 23L20 40L14 23M30 23L24 40L41 23" fill="none" />
      <rect x="17" y="38" width="10" height="7" rx="2" fill={metallic} />
    </g>{:else}{#if part.slot === 'separator'}<g transform={part.radial ? 'rotate(90 22 24)' : ''}>
        <rect x="3" y="14" width="38" height="20" rx="4" fill={metallic} />
        <path d="M3 19H41V29H3Z" fill={dark} />
        {#each [6, 16, 26] as x}
          <path d={'M' + x + ' 28l5-8h6l-5 8Z'} fill={i === 2 ? '#7ef0d1' : '#ffc354'} />
        {/each}
      </g>{:else}{#if part.slot === 'pod'}<g transform={'translate(0 ' + (13 - part.length * 10) + ')'}>
          <path d={part.probe ? 'M8 36V20Q8 4 22 4T36 20V36Z' : 'M7 36L17 7H27L37 36Z'} fill={metallic} />
          <path d="M12 19H32L34 25H10Z" fill={dark} />
          <path d="M7 35H37V39H7Z" fill={trim} />
          {#if part.id === 'pod-scout'}<path d="M9 30H35V32H9Z" fill={trim} />{/if}
        </g>{:else}{#if part.slot === 'engine'}
          <rect x="9" y="7" width="26" height="11" fill={metallic} />
          <path d="M11 15H33V20H11Z" fill={trim} />
          {#each Array.from({ length: Math.min(3, part.bells) }) as _, j}
            <g transform={part.bells > 1 ? 'translate(' + j * 11 + ' 9) scale(.5 .75)' : ''}>
              <path d="M16 19H28L36 40H8Z" fill={metallic} />
              <path d="M9 36H35L36 40H8Z" fill="#566377" />
            </g>
          {/each}
        {:else}{#if part.slot === 'tank'}<g transform={'translate(0 ' + (i % 3) * 2 + ')'}>
              <rect x="10" y="5" width="24" height="36" rx="4" fill={metallic} />
              <path d="M10 9H34V14H10Z" fill={trim} />
              <path d="M10 33H34V38H10Z" fill={dark} />
            </g>{:else}{#if part.slot === 'fins' && i}
              <path d={'M9 6L' + (28 + part.width * 6) + ' 32V40H9Z'} fill={metallic} />
              <path d="M9 5L15 12V40H9Z" fill={trim} />
            {:else}{#if part.slot === 'boost' && i}
                <g transform="translate(14 2)">
                  <path d="M0 13L8 1L16 13V36H0Z" fill={metallic} />
                  <path d="M0 13L8 1L16 13Z M0 28H16V32H0Z" fill={trim} />
                  <path d="M4 36H12L15 41H1Z" fill={dark} />
                </g>
              {:else}<g transform="translate(9 11)" stroke="#d7eeff">
                  <Icon i={part.slot === 'utility' ? attachments[part.shape] || HardDrive : X} size={26} />
                </g>{/if}{/if}{/if}{/if}{/if}{/if}{/if}
</svg>

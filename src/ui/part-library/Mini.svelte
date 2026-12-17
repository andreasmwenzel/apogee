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
  {#if part.slot === 'chute'}<g stroke="#ffe2be" stroke-width="1.2">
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
        </g>{:else}{#if part.slot === 'engine'}
          <rect x="9" y="7" width="26" height="11" fill={metallic} />
          <path d="M11 15H33V20H11Z" fill={trim} />
          {#each Array.from({ length: Math.min(3, part.bells) }) as _, j}
            <g transform={part.bells > 1 ? 'translate(' + j * 11 + ' 9) scale(.5 .75)' : ''}>
              <path d="M16 19H28L36 40H8Z" fill={metallic} />
              <path d="M9 36H35L36 40H8Z" fill="#566377" />
            </g>
          {/each}
        {:else}{#if ['tank', 'upper'].includes(part.slot)}<g transform={'translate(0 ' + (i % 3) * 2 + ')'}>
              <rect x="10" y="5" width="24" height="36" rx="4" fill={metallic} />
              <path d="M10 9H34V14H10Z" fill={trim} />
              <path d="M10 33H34V38H10Z" fill={dark} />
              {#if part.slot === 'upper'}<path d="M18 38H26L30 45H14Z" fill="#718198" />{/if}
            </g>{:else}{#if part.slot === 'fins' && i}
              <path d={'M9 6L' + (28 + part.width * 6) + ' 32V40H9Z'} fill={metallic} />
              <path d="M9 5L15 12V40H9Z" fill={trim} />
            {:else}{#if part.slot === 'boost' && i}
                {#each [5, 24] as x}
                  <g transform={'translate(' + x + ' 3)'}>
                    <path d="M0 14L7 1L14 14V38H0Z" fill={metallic} />
                    <path d="M0 14L7 1L14 14Z M0 30H14V35H0Z" fill={trim} />
                  </g>
                {/each}
              {:else}<g transform="translate(9 11)" stroke="#d7eeff">
                  <Icon i={part.slot === 'utility' ? attachments[part.shape] || HardDrive : X} size={26} />
                </g>{/if}{/if}{/if}{/if}{/if}{/if}{/if}
</svg>

<script lang="ts">
  let { leg }: { leg: number } = $props()
</script>

<svg
  class="emblem"
  fill="none"
  viewBox="0 0 92 76"
  stroke="currentColor"
  stroke-width="1.4"
  aria-hidden="true"
>
  {#if leg === 0}
    <path d="M8 67Q36 43 84 57 M14 71Q38 52 74 59" opacity=".5" />
    <path d="M21 62Q27 23 71 11" stroke-dasharray="2 4" />
    <g transform="rotate(37 50 35)">
      <path fill="currentColor" d="M46 40V22Q46 16 50 9Q54 16 54 22V40L59 45V51L53 48H47L41 51V45Z" />
      <path d="M48 51L50 66 52 51" stroke-width="2" />
    </g>
    <path d="M13 32h9m-4.5-4.5v9M68 33h6m-3-3v6" />
  {:else}{#if leg === 1}
      <circle cx="46" cy="38" r="29" stroke-dasharray="2 5" />
      <circle cx="46" cy="38" r="14" />
      <circle cx="46" cy="38" r="7" />
      <path d="M46 5V28M46 48v23M10 38h26M56 38h26M26 19l10 9M56 48l10 9M26 57l10-9M56 28l10-9" />
    {:else}
      <path d="M5 60L20 53 32 61 60 61 75 49 87 54M33 68h28" />
      <path
        d="M46 3v14m-6-6 6 6 6-6M35 38H57L54 26H38Z M32 39H60V44H32Z M36 44L26 55M56 44L66 55 M21 55h10M61 55h10M43 44L39 50H53L49 44 M46 53V58"
        stroke-width="2"
      />
      <path d="M15 15L29 32M77 15L63 32" stroke-dasharray="3 4" />
    {/if}{/if}
</svg>

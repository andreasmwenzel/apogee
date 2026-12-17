<script lang="ts">
  import type { Snippet } from 'svelte'
  let { children }: { children: Snippet } = $props()
</script>

<main>
  <svg class="stars" width="100%" height="100%" aria-hidden="true">
    <defs>
      <pattern id="sky-dust" width="417" height="311" patternUnits="userSpaceOnUse">
        <path
          stroke="#a5cfff"
          opacity=".5"
          stroke-width="1.4"
          stroke-linecap="round"
          d="M15 92h0m45-34h0m23 80h0m148-104h0m87 27h0m36 157h0m-99-84h0m-154 51h0m39 11h0m-91 39h0m181 56h0m112-11h0m47-97h0M125 78h0m29 21h0m42 66h0m-24 83h0m103-45h0m81-93h0M5 275h0m41-133h0M382 24h0"
        />
        <path
          stroke="white"
          stroke-linecap="round"
          opacity=".85"
          d="M12 38h0m68-24h0m11 74h0m169-6h0m25 38h0m113 5h0m-34 63h0m-44 52h0m-115-25h0m-99 4h0m-57 57h0m117 14h0M204 51h0m36 66h0m-51 21h0m-174 62h0m258 46h0m129 41h0"
        />
        <circle cx="139" cy="42" r="1" fill="#e6f9ff" />
        <circle cx="289" cy="180" r="1.2" fill="#94cfff" />
        <circle cx="68" cy="264" r=".9" fill="#ffdab3" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#sky-dust)" />
  </svg>
  <div class="limb" aria-hidden="true"></div>
  <div class="sunrise" aria-hidden="true"></div>
  <h1 aria-label="Apogee">
    <svg viewBox="0 0 52 46" aria-hidden="true">
      <path d="M6 40 26 3l16 34-14-7-3-13-7 15z" fill="#f6faff" />
      <path d="M15 21C-4 33 1 43 22 34 37 28 48 18 50 11 45 17 30 25 19 28 7 32 6 28 15 21Z" fill="#ff702c" />
      <path d="M29 34l13-7 5 12z" fill="#f6faff" />
    </svg>
    <svg viewBox="0 0 412 44" fill="none" stroke="#f4f9ff" stroke-width="7" aria-hidden="true">
      <path d="M4 42 27 4h4l23 38M13 29h32M79 43V5h33q8 0 8 8v5q0 8-8 8H79" />
      <rect x="148" y="5" width="44" height="34" rx="9" />
      <path
        d="M264 14q0-9-9-9h-26q-9 0-9 9v16q0 9 9 9h26q9 0 9-9v-7h-21M336 5h-42v34h42m-42-17h38M408 5h-42v34h42m-42-17h38"
      />
    </svg>
  </h1>
  {@render children()}
</main>

<style>
  main {
    position: relative;
    isolation: isolate;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100dvh;
    margin: 0;
    overflow: hidden;
    background: radial-gradient(ellipse at 56% 105%, #102e57, #09182f 38%, #040a18 70%, #020611);
    color: #eaf4ff;
    font:
      15px/1.5 system-ui,
      sans-serif;
  }
  .stars,
  .limb,
  .sunrise {
    position: absolute;
    z-index: -1;
    pointer-events: none;
  }
  .stars {
    inset: 0;
    mask-image: linear-gradient(black, #0009 65%, transparent 95%);
  }
  /* A circular limb with a consistent rise across the width, even in portrait. */
  .limb {
    top: 74%;
    width: 420vw;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(
      closest-side,
      #030813 calc(100% - 24dvh),
      #051127 calc(100% - 12dvh),
      #0b2951 calc(100% - 4dvh),
      #1f68ae calc(100% - 5px),
      #abe8ff
    );
    box-shadow:
      0 -1px 1px #fff,
      0 -4px 15px #36adff,
      0 -10px 60px #206ef2aa;
  }
  @media (orientation: portrait) {
    .limb {
      width: 270vw;
    }
  }
  .sunrise {
    inset: 0;
    background:
      radial-gradient(ellipse 14% 0.35% at 50% 74%, #fff, transparent),
      radial-gradient(ellipse 7% 1.6% at 50% 74%, #fff, #ffe09b80 42%, transparent),
      radial-gradient(ellipse 24% 7% at 50% 74%, #ffac6e, #fc5f2c50 50%, transparent);
    mix-blend-mode: screen;
  }
  h1 {
    position: absolute;
    display: grid;
    justify-items: center;
    gap: min(2.8dvh, 22px);
    bottom: calc(50% + clamp(3.6rem, 10dvh, 76px));
    margin: 0;
  }
  h1 svg:first-child {
    width: min(11dvh, 20vw);
  }
  h1 svg:last-child {
    width: min(42dvh, 72vw);
  }
</style>

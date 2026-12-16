<!-- A fixed-size scene behind the controls. It has no scale or input handlers. -->
<svg viewBox="0 0 640 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <radialGradient id="sky">
      <stop stop-color="#3080ad" /><stop offset="1" stop-color="#060f20" />
    </radialGradient>
    <linearGradient id="sea" x2="0.2" y2="1">
      <stop stop-color="#80ecff" /><stop offset=".025" stop-color="#248cd9" />
      <stop offset=".11" stop-color="#135589" /><stop offset=".28" stop-color="#102c52" />
      <stop offset="1" stop-color="#071429" />
    </linearGradient>
    <radialGradient id="shade" cx=".31" cy="0" r=".62">
      <stop stop-color="#172856" stop-opacity="0" /><stop offset="1" stop-color="#060e20" />
    </radialGradient>
    <clipPath id="limb"><ellipse cx="355" cy="272" rx="404" ry="169" /></clipPath>
  </defs>
  <rect width="640" height="180" fill="#070e1e" />
  <ellipse cx="245" cy="140" rx="270" ry="137" fill="url(#sky)" opacity=".85" />
  {#each Array(120) as _, i}
    <circle
      cx={(i * 181) % 640}
      cy={(i * i * 7 + i * 41) % 159}
      r={i % 9 === 0 ? 1 : 0.55}
      fill="#e0f6ff"
      opacity={0.3 + (i % 5) / 8}
    />
  {/each}
  <g transform="rotate(-8 320 120)">
    <ellipse cx="355" cy="272" rx="404" ry="169" fill="url(#sea)" stroke="#afffff" stroke-width="2" />
    <g clip-path="url(#limb)" fill="none">
      {#each Array(32) as _, i}
        <path
          transform={'translate(' +
            (((i * 127) % 550) - 35) +
            ' ' +
            (107 + ((i * 179) % 100)) +
            ') scale(' +
            (0.5 + (i % 5) / 5) +
            ' .6)'}
          d="M0 6q14-5 20 1l18-5 12 3 23-4 24 7-23 1-4-3-15 4-21-2-14 6Z"
          fill="#c9fbff"
          opacity={0.1 + (i % 4) / 12}
        />
      {/each}
      <ellipse cx="355" cy="272" rx="404" ry="169" fill="url(#shade)" />
    </g>
  </g>
  <path d="M-5 160 Q243 13 645 29" fill="none" stroke="#a1eaff" stroke-opacity=".7" stroke-dasharray="5 4" />
  <g transform="translate(320 48) rotate(82)">
    <circle r="20" stroke="#c6f6ff" fill="#07182b" fill-opacity=".8" />
    <path d="M-9 10 0-13 9 10 0 6Z" fill="#fff" /><path d="M-4 10 0 17 4 10Z" fill="#ff8849" />
  </g>
</svg>

<style>
  svg {
    width: 100%;
    height: max(132px, 28cqi);
    display: block;
    pointer-events: none;
  }
</style>

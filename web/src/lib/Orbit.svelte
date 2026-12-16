<svg viewBox="0 0 580 200" class="orbit" aria-hidden="true">
  <defs>
    <radialGradient id="sun">
      <stop stop-color="#fffce1" offset="0.19" />
      <stop stop-color="#ffc264" offset="0.214" />
      <stop stop-color="#ff8125" stop-opacity=".5" offset=".225" />
      <stop stop-color="#f55f18" stop-opacity=".12" offset=".52" />
      <stop stop-color="#ff702c" stop-opacity="0" offset="1" />
    </radialGradient>
    <radialGradient id="terra" cx=".87" cy=".17" r=".83">
      <stop stop-color="#cefbff" /><stop offset=".38" stop-color="#4cd1fe" />
      <stop offset=".74" stop-color="#196dcd" /><stop offset="1" stop-color="#071a42" />
    </radialGradient>
    <radialGradient id="rust" cx="0" cy=".77" r=".91">
      <stop stop-color="#ffe4aa" /><stop offset=".56" stop-color="#fa7c40" /><stop
        offset="1"
        stop-color="#752b3e"
      />
    </radialGradient>
  </defs>
  {#each Array(135) as _, i}
    <circle
      cx={(i * 347) % 580}
      cy={(i * i * 71 + i * 131) % 199}
      r={i % 9 === 0 ? 1 : 0.52}
      fill="#b6dafa"
      opacity={0.2 + (i % 5) / 7}
    />
  {/each}
  <g transform="translate(295 96) rotate(-13)">
    {#each [74, 130, 210, 296, 390] as r}
      <ellipse rx={r} ry={r * 0.32} stroke="#729dce" stroke-opacity=".42" fill="none" />
    {/each}
    <circle r="98" fill="url(#sun)" />
    <circle cx="67" cy="10" r="4" fill="#d39f85" />
    <circle cx="-126" cy="-10" r="7" fill="#e2ae73" />
    <circle cx="181" cy="-34" r="12" fill="url(#rust)" />
    <circle cx="-241" cy="-55" r="27" fill="url(#terra)" />
    <circle cx="-208" cy="-81" r="5" fill="#d0dceb" />
  </g>
</svg>

<svg class="orbits" viewBox="0 0 400 235" aria-hidden="true">
  <defs>
    <radialGradient id="sun">
      <stop stop-color="#fff" /><stop offset=".18" stop-color="#fff6cb" /><stop
        offset=".21"
        stop-color="#ffcd77"
      /><stop offset=".23" stop-color="#ff9e44" stop-opacity=".8" /><stop
        offset=".38"
        stop-color="#ff7b26"
        stop-opacity=".3"
      /><stop offset="1" stop-color="#fb6a21" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="sphere" cx=".88" cy=".29" r=".88">
      <stop stop-color="white" /><stop offset=".28" stop-color="var(--paint)" /><stop
        offset=".65"
        stop-color="color-mix(in srgb,var(--paint) 70%,#091831)"
      /><stop offset="1" stop-color="#040819" />
    </radialGradient>
    <radialGradient id="mars" cx=".12" cy=".45" r=".85">
      <stop stop-color="#ffedb2" /><stop offset=".4" stop-color="#f38453" /><stop
        offset="1"
        stop-color="#351130"
      />
    </radialGradient>
  </defs>
  <g transform="translate(200 117) rotate(-19)" stroke="#92c9ff65" stroke-width=".8" fill="none">
    <ellipse rx="58" ry="22" /><ellipse rx="99" ry="38" /><ellipse rx="148" ry="57" /><ellipse
      rx="193"
      ry="74"
    />
    <circle r="90" fill="url(#sun)" stroke="none" /><circle cx="53" cy="-9" r="4" fill="#fff3bf" />
    <circle cx="76" cy="24" r="11" fill="url(#mars)" /><circle
      cx="-122"
      cy="32"
      r="23"
      fill="url(#sphere)"
    /><circle cx="-92" cy="45" r="5" fill="#aec4d0" />
    <circle cx="180" cy="-27" r="17" fill="url(#mars)" /><ellipse
      cx="180"
      cy="-27"
      rx="28"
      ry="6"
      stroke="#ffdaa8"
      transform="rotate(-12 180 -27)"
    />
  </g>
</svg>

<style>
  svg {
    width: 112%;
    display: block;
    margin: 0 -6% 1rem;
  }
  @media (max-width: 700px) {
    svg {
      position: absolute;
      width: 42%;
      right: 0;
      top: -1.5rem;
      margin: 0;
      max-height: 7rem;
      pointer-events: none;
    }
  }
</style>

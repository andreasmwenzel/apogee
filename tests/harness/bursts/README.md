# Impact bursts

With the dev server running, open `/tests/harness/bursts/`. The page draws [part destruction bursts](../../../src/render/impact-burst.ts) in WebGL and Canvas side by side. It has no player profile or save data.

- **Stack** loops five staggered failures on a plain stack at one scale. Use it to judge how much of a ship each burst hides. Append `&time=0.45` to freeze a frame.
- **Sheet** frames every part radius at eleven radii per cell, so rows compare character and columns compare timing.
- Compare air and vacuum. Vacuum fire thins quickly, sparks coast in straight lines and no smoke remains.

`node tests/harness/bursts/chrome.ts .scratch/bursts` checks both renderers and saves captures. It prints coverage for each radius and the cost of 64 simultaneous bursts. The run fails if a burst outlives two seconds, leaves smoke in vacuum or washes out more than a fifth of its frame. Chrome's software WebGL finishes frames asynchronously, so only compare the Canvas timing between runs.

After building, run `node tests/harness/bursts/flight.ts test-results/impacts` and repeat with `--canvas`. These use the standalone game and isolated Chrome pages. Each run captures three approaches from the [landing fixture](../chamber/flight.ts) at 1280 × 720, plus reduced-motion views for both terminal outcomes.

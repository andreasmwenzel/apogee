# Atmospheric wakes · 2026-12-18

Compared `87d58e6` with `4ec6fd9` in five alternating Chrome runs at 1280 × 720 using hardware WebGL on Intel UHD 630 via ANGLE Vulkan. The scene has one or eight rockets ascending at 220 m/s, spaced 36 m apart. Camera distances are 85 and 420 scene units. Values are medians in milliseconds per frame, rounded to three decimals.

| Ships | Preparation before → after | Near draw before → after | Far draw before → after |
| ----- | -------------------------- | ------------------------ | ----------------------- |
| 1     | 0.065 → 0.015              | 0.508 → 0.475            | 0.542 → 0.467           |
| 8     | 0.533 → 0.108              | 0.567 → 0.567            | 0.433 → 0.450           |

The eight-ship case used 1,987 points, down from 3,072. Moving the coordinate transforms out of the particle loop and sampling by distance cut preparation time by about 80%. The eight-ship draw differences are too small to distinguish from noise and timer rounding. The new textured billows use a shared 128 × 128 texture. The 256-point cap can shorten trails during fast flight.

Run `node tests/harness/trail-cost.ts` on the new revision. To compare the baseline, use the same two trail harness files with the older renderer. Keep the Chrome graphics backend identical for both runs. The default browser helper permits software rendering, so check the backend before comparing with these numbers.

The [harness](../tests/harness/trail-draw.ts) warms up for 600 frames. Preparation includes fixture motion, sampling and CPU array writes. Neither measurement captures recurring uploads to GPU buffers. Draw timing uses frozen geometry, 12 draws per batch and one synchronizing pixel readback. Both use the median of nine batches. This measures elapsed time on a shared machine. It excludes terrain, vehicles, flight simulation and HUD rendering, so it cannot predict whole-game frame rate or isolate GPU time.

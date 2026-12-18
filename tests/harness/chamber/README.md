# Crash chamber

Run `npm run chamber` to open the chamber locally. With the dev server already running, open `/tests/harness/chamber/`. This tool has no player profile or save data.

- Choose **Tip test**, then run it again with half stance increased from 1.8 to 2.5 m. The lander starts one metre above the plane. Horizontal position includes the approach.
- Compare **Direct hit** and **Glancing hit**. Only the starting height changes. Both objects feel the same gravity when enabled. In vehicle trials there is no surface.
- Choose **Rupture**, slow playback to 0.1× and select a separation in the log. Advance one tick at a time or scrub through the next contacts. Turn separation off for a control run. A and B identify the original fixtures. Numbers identify their fragments.

## Reproduce the trials

- `npm run harness:chamber --silent` emits one JSON record for each of 15 twelve-second trials including matched controls.
- `node tests/harness/chamber/sweep.ts` runs 162 stance trials, 16 descents through the game session and seven structural impacts. Each stance row lists outcomes at 0 through 8 m/s in order. The live descents allow 90 seconds.
- `node --test tests/{landing,chamber,contact}.test.ts` checks the physics and replay. Run `npm run test:chamber` for the browser flow.
- After `npm run build`, run `node tests/harness/chamber/gallery.ts test-results/landing` for the chamber and in-game reports. Append `--canvas` after a separate output directory to compare renderers. The game captures use isolated test flights.

## Model and limits

The [fixture builder](sections.ts) uses core dimensions, cylinder inertias, catalog masses and live tank fill. The [gear solver](../../../src/flight/landing.ts) advances at 240 Hz in the plane of travel. Stance is half the distance between two projected supports. The chamber can vary it beyond the stock gear span. Grip is 0.8 on a pad, 0.035 on ice and 1.1 on rock. Compare the first foot, peak strokes, strut force and shear. The hard stop impulse is separate from strut force. A blank outcome at the time limit means the trial has no final gear result.

At each joint, subtract external impulses on the lower section from its change in momentum, including spin. Compare the resulting axial and transverse impulse with a provisional limit based on reduced mass and the weaker adjacent part’s impact speed. Shear is weighted by 1.4. Pieces inherit the parent velocity field. Turn separation off to isolate its effect. No energy is spent on fracture. Local strike energy estimates overlap across simultaneous contacts. Use the isolated run’s change in kinetic energy to measure loss.

The chamber samples discrete contact probes and can miss grazing hits. It does not reproduce arbitrary VAB assemblies. Live multiplayer uses swept 3D cores. Flight uses axial crushing for hull damage. The experimental joint model stays in the chamber. See the [measured results](../../../research/2026-12-18-landing-loads.md).

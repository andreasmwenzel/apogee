# Crash chamber

Run `npm run chamber` to open the chamber locally. With the dev server already running, open `/tests/harness/chamber/`. This tool has no player profile or save data.

- Choose **Tip test**, then run it again with half stance increased from 1.8 to 2.8 m. The lander starts one metre above the plane. Horizontal position includes the approach.
- Compare **Direct hit** and **Glancing hit**. Only the starting height changes. Both objects feel the same gravity when enabled. In vehicle trials there is no surface.
- Choose **Rupture**, slow playback to 0.1× and select a separation in the log. Advance one tick at a time or scrub through the next contacts. Turn separation off for a control run. A and B identify the original fixtures. Numbers identify their fragments.

## Reproduce the trials

- `npm run harness:chamber --silent` emits one JSON record for each of 15 twelve-second trials including matched controls.
- `node tests/harness/chamber/sweep.ts` runs 162 stance trials, 16 descents through the game session and seven structural impacts. Each stance row lists outcomes at 0 through 8 m/s in order. The live descents allow 90 seconds.
- `node tests/harness/chamber/strikes.ts` sweeps 125 approaches at three solver rates. See the [joint report](../../../research/2026-12-18-joint-fracture.md).
- `node --test tests/{landing,chamber,contact,fracture}.test.ts` checks the physics and replay. Run `npm run test:chamber` for the browser flow.
- After `npm run build`, run `node tests/harness/chamber/gallery.ts test-results/landing` for the chamber and in-game reports. Append `--canvas` after a separate output directory to compare renderers. The game captures use isolated test flights.

## Model and limits

The [fixture builder](sections.ts) uses core dimensions, cylinder inertias, catalog masses and live tank fill. The [gear solver](../../../src/flight/landing.ts) advances at 240 Hz in the plane of travel. Stance is half the distance between two projected supports. The chamber can vary it beyond the stock gear span. Grip is 0.8 on a pad, 0.035 on ice and 1.1 on rock. Compare the first foot, peak strokes, strut force and shear. The hard stop impulse is separate from strut force. A blank outcome at the time limit means the trial has no final gear result.

At each joint, subtract external impulses from the change in linear and angular momentum below the joint. Shift the resulting moment to the interface. The combined load uses axial impulse, 1.4 times shear impulse and bending impulse divided by the smaller adjoining radius. For each adjacent part multiply dry mass by rated impact speed. The smaller product sets joint capacity. Fuel changes the motion and load. The rating stays fixed.

The chamber estimates mean loads over a 12 ms pulse. Each separation reserves half the rated force times 20 mm of travel from the contact group's kinetic loss. Fragments inherit the parent velocity field. Red edges show which interfaces tore. Turn separation off to compare a rigid control. Never sum individual strike estimates across simultaneous contacts.

Free-flight probes sweep through translation and rotation with up to 24 refinements per pair and 12 events per step. Remaining overlaps and ground contacts resolve at tick boundaries. Grazes and sustained contact remain approximate. The chamber does not reproduce arbitrary VAB assemblies. Live multiplayer uses swept 3D cores. Flight uses axial crushing for hull damage. The experimental joint model stays in the chamber.

# Crash chamber

Run `npm run chamber` to open the chamber locally. With the dev server already running, open `/tests/harness/chamber/`. This tool has no player profile or save data.

- Choose **Tip test**, then run it again with half stance increased from 1.8 to 2.5 m. The lander starts one metre above the plane. Horizontal position includes the approach.
- Compare **Direct hit** and **Glancing hit**. Only the starting height changes. Both objects feel the same gravity when enabled. In vehicle trials there is no surface.
- Choose **Rupture**, slow playback to 0.1× and select a separation in the log. Advance one tick at a time or scrub through the next contacts. Turn separation off for a control run. A and B identify the original fixtures. Numbers identify their fragments.

Run `npm run harness:chamber --silent` for one JSON record per 12-second trial. The runner adds matched controls to the browser presets. Use `node --test tests/chamber.test.ts tests/contact.test.ts` for physics regressions and `npm run test:chamber` for the isolated browser flow.

## Model and limits

The chamber uses a 240 Hz planar simulation. One disc of radius 1 m represents each part. The catalog supplies dry mass, propellant capacity and impact speed. The discs have uniform density and sit on a rigid spine. This deliberately standardizes geometry for comparisons. It does not predict the exact performance of a VAB design.

The [impulse solver](../../../src/flight/impulse.ts) uses velocity at the contact point, including spin. A plane has zero inverse mass. Friction is bounded by the normal impulse. Pad, ice and rock use experimental friction coefficients of 0.8, 0.035 and 1.1. Hard contacts above 0.5 m/s use 0.2 restitution. Each massless foot works along the surface normal with half the combined spring and damping rates. Feet only contact terrain. Stroke and frequency come from [flight suspension](../../../src/flight/impact.ts).

Each logged strike estimates available normal energy as half the effective contact mass times closing speed squared. These estimates overlap when several points touch. Never sum them as dissipated energy. At a hard contact, compare that estimate with half the struck part's loaded mass times its catalog impact speed squared. Exceeding this threshold cuts its neighboring joints. The pieces inherit the parent velocity field. Individual parts stay intact. This rule tests separation and momentum transfer. It does not model fracture work, load propagation or material deformation.

The chamber detects contacts at tick boundaries within a limited input range. It can miss grazing hits. Live multiplayer retains swept 3D cores and shares the normal impulse calculation. Live landings retain their existing touchdown rules. Neither game mode enables experimental breakup.

# Landing loads and joint separation · 2026-12-18

**Recommendation.** Give pilots a choice of gear span next. At 6 m/s of drift, widening the support spacing from 3.6 to 5 m saved the same lander. Keep the joint experiment in the chamber until breaking a joint has a measured energy cost.

Measured on `00df19721ac26e008022e629b03d8d860b138aad` with Node 24.22.1. The [reproduction guide](../tests/harness/chamber/README.md) covers the 15 presets and controls, 162 stance runs, 16 flight sessions and seven impact speeds. These 200 runs include repeated conditions. Each is a deterministic scenario. The two Chrome renderers display the resulting game state.

## Grip can save the landing or break a brace

The Scout, T-12 and Swift stack at 20% fill weighs 9,632 kg. The fixture uses the same dimensions and mass moments as the game stack. In the matched surface pair, the feet start 1 m above a flat plane, 6.4 m apart. Gravity is 9.81 m/s². Speeds below are initial values.

| Approach                  | Pad                            | Ice                                    |
| ------------------------- | ------------------------------ | -------------------------------------- |
| 3 m/s across, 2 down      | Settled at x = 0.90 m          | Settled at x = 12.54 m                 |
| Peak stroke, left / right | 11.4 / 33.4 cm                 | 20.6 / 22.6 cm                         |
| 6 m/s across, 12 down     | Brace failed at 1,049 kN shear | Still moving at 12 s, peak shear 41 kN |

Both gentle approaches covered 0.89 m before touching. Most of the pad travel was airborne. Ice allowed 11.65 m of sliding. Stronger grip transferred load to the leading leg. In the harder approach the pad brace failed after just 3.2 cm of compression. The provisional 824 kN limit represents seven gravities on a 12 t reference load. Per-foot shear distributes net lateral impulse in proportion to support load.

![Side load at failure](landing/shear.webp)

## What a pilot can change

At 2 m/s down and 20% fuel, the last sampled sideways speed that settled upright on the pad depended on foot spacing. The sweep used whole m/s increments. These are sampled results for one stack, not certified limits.

| Foot spacing (m)            | 3.2 | 3.6 | 4.0 | 4.64 | 5.0 | 6.4 |
| --------------------------- | --- | --- | --- | ---- | --- | --- |
| Highest settled drift (m/s) | 3   | 3   | 4   | 5    | 6   | ≥8  |

The stock four-leg footprint projects to roughly 3.28–4.64 m depending on heading. Wider spans are chamber controls. Fuel also matters. A vertical 14 m/s drop took 56.7 cm of stroke empty and bottomed out at 65 cm full. Both stacks stayed together. A hard stop alone does not determine hull survival.

![Narrow stance tipping](landing/tip.webp)

## Flight sessions

The normal session tick ran with deployed stock gear, 20% fill and 2 m/s initial descent near each launch meridian. Distances begin at contact. Gravity, terrain and traction vary together here. Use the flat chamber pair to isolate grip.

| Body   | 3 m/s drift      | 6 m/s drift                                |
| ------ | ---------------- | ------------------------------------------ |
| Terra  | Settled, 0.02 m  | Tipped, 6.24 m. Lost gear, engine and tank |
| Nix    | Settled, 14.31 m | Settled, 60.53 m                           |
| Selene | Tipped, 6.39 m   | Tipped, 7.50 m                             |
| Frost  | Settled, 55.64 m | Tipped, 167.03 m                           |

A separate 26 m/s vertical Terra drop exhausted both struts and left a recoverable pod. Rollout supports physical acceleration through 4× and a powered departure when the engines can lift the craft. Replay tests resume a checkpoint mid-slide.

![Selene after tipping](landing/selene.webp)
![Surviving pod after axial crushing](landing/crush.webp)

## Where the stack breaks

At 4 m/s the centered strike on a symmetric depot removed 17.02 kJ with negligible spin. Raising the projectile by 4.95 m removed 13.22 kJ and spun the target clockwise at 0.217 rad/s. Across the isolated trials maximum linear and angular momentum errors stayed below 3 × 10⁻¹¹ kg m/s and 2 × 10⁻⁸ kg m²/s respectively.

A separate strike 2.2 m below the center of a mixed stack broke zero, one, two and three joints at 8, 10, 12 and 35 m/s respectively. The engine mount went first. At 22 m/s the two-cut trial and the rigid control both lost 498.84 kJ. Fragments inherit the post-contact velocity field. Separation conserves momentum but spends no energy on fracture.

![Peak transmitted load](landing/shock.webp)
![Separated sections](landing/fragments.webp)

The next structural test should vary time step and angle against a known fracture budget. The chamber uses discrete probes and provisional material limits. Live ship collisions still use swept hulls. Flight ground damage uses axial crushing. A planar stance cannot predict cross-slope roll, and water still needs its own entry and flotation model.

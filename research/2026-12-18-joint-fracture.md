# Where a stack breaks · 2026-12-18

Run `node tests/harness/chamber/strikes.ts` on `bc3eb7ee19150347422ccc71269dd3cb7b6bbce8` with Node 24.22.1. Each JSON line gives one approach at three rates. The [chamber guide](../tests/harness/chamber/README.md) explains replay and units.

## Same speed, different failures

A Scout strikes a Swift, two empty T-12 tanks and another Scout at 22 m/s in free flight. Move only the aim point up the stationary target. Height is relative to its mass center.

| Height | Dominant load at the most stressed mount | Broken interfaces | Fracture work | Total loss at 240 Hz |
| ------ | ---------------------------------------- | ----------------- | ------------: | -------------------: |
| −2.2 m | Shear                                    | Engine and middle |      22.66 kJ |            484.93 kJ |
| 0 m    | Bending                                  | All three         |      38.32 kJ |            524.31 kJ |
| +2.2 m | Bending                                  | Middle and pod    |      31.32 kJ |            429.08 kJ |

At −2.2 m the engine mount held at 10 m/s and separated at 12 m/s. At 22 m/s the tank joint tore too. The pod stayed attached to the upper tank even at 35 m/s. A change of aim can do more than a change of speed. These outcomes depend on the rounded probes, assumed capacities and instantaneous rigid stack response.

![Two simultaneous failures at different interfaces](fracture/joint.webp)

At 0.451 s the engine mount reached 197% of combined capacity. Shear contributed most. Bending dominated at the middle joint. The labels identify the largest contribution to a combined score. The red edges belong to the two sides of each broken interface. After separation, the incoming pod struck the upper fragment again.

![The upper tank and pod stay together while other sections tumble](fracture/rupture.webp)

## Timing and conservation

The sweep varies speed (6, 8, 12, 22, 35 m/s), approach angle (−20° through 20° in 10° steps) and aim height (−4, −2.2, 0, 2.2, 4 m). Each run lasts three seconds at 120, 240 or 480 Hz. No gravity, thrust or terrain. Each comparison changes only the time step.

- Sampling overlaps at tick ends changed the broken joints in 9 of 125 comparisons between 240 and 480 Hz during development.
- Solving the first hit fixed the joint differences. Later collisions still changed the lost energy by up to 50.31 kJ across rates at −2.2 m, +20°, 22 m/s.
- Sweeping rotating probes through later strikes gave identical joint lists at all three rates for all 125 approaches. The largest spread in total loss was 0.000886 J. Final momentum errors across 375 runs stayed below 6 × 10⁻¹¹ kg m/s linear and 5 × 10⁻⁸ kg m²/s angular.

## What the experiment establishes

The cases are repeatable. They do not validate real hardware strengths. A provisional 12 ms pulse converts impulse to mean force. The assumed tear distance is 20 mm. The solver reserves fracture work from energy already dissipated during contact, strongest overload first. It cannot spend that energy twice. It does not yet change rebound as a mount yields. The first impulse still acts on a rigid assembly.

**Next experiment.** Compare the same joint between a stiff and a yielding shell. Resolve deformation and rebound during contact. Test a crushed engine bell with an intact mount against a cleanly detached engine. A detached tank can stay sealed. Only show venting when a tank wall or feed connection fails, with remaining propellant and the opening determining the effect. Preserve the geometry and motion of surviving sections. Reserve flame for an ignition event.

The flight renderer currently generates a terminal effect separately. Before bringing these results into flight, give both renderers the same failure time, part identities, local break plane and fragment poses. Keep the load annotations in the chamber. Test the result against the actual physical fragments before adding cosmetic debris.

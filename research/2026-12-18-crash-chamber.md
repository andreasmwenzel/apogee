# Crash chamber trials · 2026-12-18

Tested `6a89bb0` with Node 24. Run `npm run harness:chamber --silent` to repeat the 13 cases. Each ran for 2,880 ticks (12 seconds). The [chamber guide](../tests/harness/chamber/README.md) describes the fixtures and assumptions.

## Landings

The lander carries a Swift, a T-12 at 20% fill and a Scout unless specified. Gravity is 9.81 m/s². Initial clearance is 1 m. Speeds below are initial speeds.

| Trial                                  | Result                                                                                                                                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2 m/s down, 3 m/s sideways, 5 m stance | Both surfaces saw 4.90 m/s at contact. The center had traveled 0.89 m horizontally on approach. It settled at 0.89 m on the pad and 12.54 m on ice, about 11.65 m of additional travel on ice.                    |
| Same drop, 6 m/s sideways on the pad   | A 3.6 m stance tipped to −98.7°. A 5 m stance settled upright. Neither ran out of suspension travel.                                                                                                              |
| 12° slope, −5° initial tilt            | Right foot first, then left. Peak compression reached 0.408 m. The settled tilt was 12.84°.                                                                                                                       |
| 14 m/s down, no drift                  | Empty tank used 0.567 m of travel. Full tank used all 0.65 m. Both stayed together.                                                                                                                               |
| 26 m/s down, no drift                  | Both feet bottomed out and the engine separated from the tank and pod. Do not interpret the direction of the subsequent fall. The remaining stack balances on a round contact and tiny perturbations pick a side. |

A fixed 12 solver passes gave the perfectly vertical hard drop a spurious 0.019 rad/s spin at separation. Solving until the largest velocity correction falls below 1e−10 m/s, capped at 96 passes, reduced this to about 2e−11 rad/s. The regression checks spin at separation.

## Free impacts

| Trial                                               | Result                                                                                                                                                                                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scout at 4 m/s into three empty T-12 tanks          | A centered hit produced zero spin and removed 17.02 kJ of kinetic energy. Moving the Scout up 2 m spun the target clockwise at 0.433 rad/s and removed 13.68 kJ.                                                                                                 |
| Scout at 22 m/s, 0.8 m below a mixed stack's center | The struck tank separated from both neighbors. The target became an engine, a tank and a tank with a pod. With separation disabled the target stayed intact. Kinetic losses were 475.65 and 469.96 kJ respectively. The difference includes subsequent contacts. |
| Scout at 40 m/s with 6 m offset                     | Clear miss. No energy change.                                                                                                                                                                                                                                    |

Across these five zero-gravity runs, maximum linear momentum drift was below 2e−11 kg·m/s and angular momentum drift below 2e−8 kg·m²/s. These are numerical checks on the solver. They do not validate friction or breaking thresholds against real hardware.

**Recommendation.** Try actual compiled hull outlines, mass properties and gear mounts next. Repeat the width and fuel comparisons with the same craft in flight and in the chamber. The pilot can act on those differences. Before tuning destruction, check how much the round proxies and simultaneous contacts bias the result. Keep soft soil and flotation as separate follow-up trials.

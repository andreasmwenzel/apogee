# Secondary impacts and tuning

18 December 2026 UTC · Node 24 · `8251405`. Run `node --test tests/debris.test.ts` and `npm run test:cooperative:browser` after building.

## Can debris affect a third pilot?

In the [orbital crossing](../tests/harness/launch/crossing.ts), a released booster strikes the second vehicle on tick 168. The engine separates and remains in flight after the original five-second effect expires. At tick 490 the test places a third pilot on a crossing path 12 m out of plane, moving at 40 m/s toward the engine. The room resolves the collision, the engine breaks and the third pilot gains velocity in the opposite direction. The third pilot's starting pose is a fixture. Contact, impulse and destruction are simulated.

![The engine above the carrier after the initial impact](debris/190.webp)

## Can a pilot change the result?

Hold the initial conditions fixed. Measure the distance from engine center to the surviving capsule's flight origin five seconds after first contact. Changing the energy fraction leaves the initial strike at tick 168 in all three cases.

| Residual energy redirected to recoil | Distance |
| -----------------------------------: | -------: |
|                                   0% |  216.8 m |
|                                   5% |  247.3 m |
|                                  20% |  303.7 m |

The 5% default is provisional. Even at zero, contact torque and the velocity inherited at separation move the engine away from the pod. This test checks sensitivity. It does not calibrate explosions against real propellants.

In **F3 → Impact physics**, change the ejection speed from 5 to 8 m/s and reset. The two-browser test verifies that the guest receives both changes and cannot edit the sliders. It runs with Canvas and WebGL.

![Impact controls during a shared launch](debris/game.webp)

## Ground check

An inverted rocket loses its pod. The tank and engine stay connected, fall and hit the pad again. The orbit of the camera reference follows the rotating site throughout. A separate low-speed drop checks adjustable rebound after checkpoint restoration.

![Tank and engine falling together](debris/076.webp)
![Second ground strike](debris/088.webp)

Each detached assembly has one collision envelope and uses the weakest core part's tolerance for the next destructive hit. The local surface response approximates a tangent plane. Debris cannot hit its own carrier or other debris. These tests do not establish a dense station breakup budget.

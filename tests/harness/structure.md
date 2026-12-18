# Structural flight experiments

Use Node 24 and `npm ci` at the repository root. These commands run on demand. The regular Node suite keeps the small [regression tests](../structure.test.ts).

| Question                                                                      | Command                                                                                                    |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Does the exposed fin break and does the other one survive?                    | `npm run harness:structure`                                                                                |
| What changed around separation?                                               | `npm run --silent harness:structure -- --case load --frame 60 --frame 61 --frame 62 --json`                |
| Does a second power path change flight before a failure?                      | `npm run harness:structure -- --sweep`                                                                     |
| Do Chrome's instruments agree with Node?                                      | `npm run harness:structure:chrome`                                                                         |
| Can I capture one frame for a bug report?                                     | `npm run harness:structure:chrome -- --renderer canvas --case mirror --frame 95 --out test-results/mirror` |
| How much time do compilation, steady flight, a mass failure and restore take? | `npm run harness:structure:bench`                                                                          |

## Read a run

The default cases use a pair of fins. Each frame is one 1/60 s simulation step. At frame 42 both fins should be attached. At frame 95 the aligned control (`coast`) should still have both. `load` loses the right fin and runs down the pump. `mirror` loses the left fin. `backup` loses the right fin but keeps thrust through the left feed. The circuit exists only in this fixture. The flight solver handles heat, damage, motion and fuel use.

The two runners accept the same `--case` and repeated `--frame` options, from 0 through 240. Custom frames report observations. Frames 42 and 95 also check the expected outcomes above. Use the Node runner's `--json` with `npm run --silent` to pipe results into another program. Time is in seconds, angles in radians, thrust in newtons, pressure in pascals, temperature in kelvins and consumption in kilograms.

The sweep runs 27 pairs of 95 steps. It combines three speeds, three angles and three initial battery charges. Each pair differs only in power redundancy. Observations must agree until a root detaches. A dead battery must consume no fuel. Use `--sweep --json` to inspect both final samples for each set of inputs. A failed assertion includes the inputs and frame.

## Inspect the browser

Install Google Chrome. The Chrome runner starts its own loopback Vite server and a temporary browser profile. It runs Canvas and WebGL unless you select one with `--renderer`. It uses the Step button to reach each requested frame after zero, checks the actual renderer and visible readings, then writes PNGs and JSON under `test-results/structure/`. The JSON includes the Node sample and Chrome's displayed text. Repeating a run replaces files with the same name. Inspect the images for missing geometry or layout problems. The runner checks text, not pixels.

For manual inspection, run `npm run dev` and open `/tests/structure.html?case=load&frame=42` in a separate profile. Append `&canvas` for the fallback. Step to 61 or watch at quarter speed. This page uses source files directly. The regular game browser suites use the last production build.

## Extend the tests

1. Add a named case in [rig.ts](rig.ts) and describe its expected loss and power state in [structure-cases.ts](structure-cases.ts). Both runners and the interactive page pick up the new case. Keep the expected result independent of solver output.
2. For another physical variable, change the fixture inputs and expose its reading in `sample()`. Add a paired check to [structure.ts](structure.ts). For a displayed quantity, check the visible unit and value in [structure-chrome.ts](structure-chrome.ts).
3. Temporarily break the behavior you care about, confirm the harness fails and undo the fault. Keep a small regression in the normal suite for a confirmed bug. Keep long experiments, screenshots and machine-dependent timing out of CI.

For timing comparisons, run on the same machine while idle and record the revision and Node version. The benchmark combines [reference flights](../../scripts/flight-baseline.ts) with [synthetic stacks](../../scripts/benchmark-structure.ts) of 10 to 1,000 instances on a single rigid body. The first script reports milliseconds per 600 ticks. The second reports median, p95 and maximum milliseconds per operation or labeled batch. Heap deltas after collection can be noisy. Neither script measures rendering.

## Timestep sensitivity in actual flight

Run `node tests/harness/aero-sweep.ts` to coast an inclined vehicle for four seconds at 251 initial speeds. Compare lost root IDs, first failure times and final pitch at 60, 120 and 240 Hz. The production solver can refine intervals when a damaged root is loaded. The sweep reports discrepancies near the boundary rather than assuming every possible starting speed must yield the same loss count at the cutoff.

## Production flight cost

Run `node tests/harness/flight-cost-runner.ts` for Node or append `--chrome` for an isolated desktop browser. Both run the same session clock without rendering. The table reports median microseconds per tick over 15 batches after six warmups. Air and orbital coast batches run 120 ticks each. Maximum warp batches run two ticks and assert that each advanced 100,000/60 simulated seconds on average. A 664-fin stack is a synthetic 1,000-part stress case. Costs include thermal sampling and fuel burn where applicable, but exclude craft construction, saves and drawing.

## Can aerodynamics reuse the structural geometry?

Run `node tests/harness/aerodynamics.ts` on Node 24. The experiment samples a simplified transverse force at each fin using its installed angle, current bend and an imposed flow at 20 kPa. It sums the moments about the current center of mass. Flight still advances with the production solver. The probe never feeds forces back into motion or failure, so these checks establish cache consistency only.

- Move a fixed amount of propellant between two tanks in 101 splits. Compare each live state with a fresh craft built through the editor's tank fill function. Both use the same probe. The fixture changes tank contents directly, bypassing pump rates.
- Check fresh and cached loads at every step of a ten-second burn and three short failure cases, then stage each craft. The reported change count tracks model identity before staging. The stale control uses launch mass properties with final bend to isolate the error from freezing the center of mass.
- Compare the current flight step alone (`baseline`), adding a freshly compiled structure and probe (`fresh`), reusing the existing structure (`reuse`), and caching fin directions and translating the summed moment from the nose (`prepared`). Each probe also calls the production mass calculation again. An integrated solver could share the mass sample for the same instant.

The timing rows report median and p95 of 28 batch averages in microseconds per step after eight warmup batches. Each batch advances one synthetic stack for 60 steps. Order rotates between batches. Initial construction, correctness checks, staging and fin loss are outside the timed runs. Compare modes within a run on an idle machine. These numbers exclude rendering and do not measure individual worst-case frame times.

## Feedback between systems

Run `node tests/harness/feedback-check.ts` or add `--chrome` to time the same kernel in an isolated desktop Chrome session. Correctness checks run in Node in both cases. No game page, graphics or saves are involved.

The fixture accelerates along a fixed path and pitches freely in constant density. It uses production geometry, mass properties, root flex, heating and failure. The local aerodynamic law, thermal links, feed switches and thrust are experimental. Failed fins stop producing loads and keep their mass. Use the structural flight tests above for separation.

At each step the fixture reads the current mass, pitch, angular rate and airspeed. Opposing fins exchange heat from their starting temperatures. Local incidence includes rotation and previous bend. Pressure drives bending, heat changes joint strength, and damage can interrupt the feed on the next step. Sum forces in assembly order before advancing the body. This lets local updates run backward without changing the result.

Compare four levels of coupling. Rigid fins affect motion, flex adds bending, thermal adds heat and damage, and linked adds heat exchange. The part layout updates one fin at a time, system runs separate passes, and hybrid separates damage from the other local work. All three share the same vehicle sample, heat exchange and final reduction. The moments variant uses the part layout and precomputes the dry and full first and second moments about the nose. This shortcut assumes one proportionally drained fuel group. A crossfeed vehicle needs coefficients per independently varying reservoir and new geometry after separation.

The runner compares layouts and reversed traversal over four seconds. A 301-speed sweep compares failure counts at 60, 120 and 240 Hz. The 1,403 m/s backup case probes an outcome sensitive to the integration step. Treat it as a convergence diagnostic. The test does not require different timesteps to agree at a failure boundary.

Timing rows give median and p95 batch averages in microseconds per step. Each of 24 measured batches follows six warmup rounds and runs 120 steps at 60 Hz starting at 700 m/s. Construction and correctness checks are excluded. Compare layouts within a run. These are kernel costs for synthetic stacks, not full gameplay frame times.

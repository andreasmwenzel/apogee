# Structural flight experiments

Use Node 24 and `npm ci` at the repository root. These commands run on demand. The regular Node suite keeps the small [regression tests](../structure.test.ts).

| Question                                                                      | Command                                                                                                    |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Does the exposed fin break and does the other one survive?                    | `npm run harness:structure`                                                                                |
| What changed around separation?                                               | `npm run --silent harness:structure -- --case load --frame 48 --frame 49 --frame 50 --json`                |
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

For manual inspection, run `npm run dev` and open `/tests/structure.html?case=load&frame=42` in a separate profile. Append `&canvas` for the fallback. Step to 49 or watch at quarter speed. This page uses source files directly. The regular game browser suites use the last production build.

## Extend the tests

1. Add a named case in [rig.ts](rig.ts) and describe its expected loss and power state in [structure-cases.ts](structure-cases.ts). Both runners and the interactive page pick up the new case. Keep the expected result independent of solver output.
2. For another physical variable, change the fixture inputs and expose its reading in `sample()`. Add a paired check to [structure.ts](structure.ts). For a displayed quantity, check the visible unit and value in [structure-chrome.ts](structure-chrome.ts).
3. Temporarily break the behavior you care about, confirm the harness fails and undo the fault. Keep a small regression in the normal suite for a confirmed bug. Keep long experiments, screenshots and machine-dependent timing out of CI.

For timing comparisons, run on the same machine while idle and record the revision and Node version. The benchmark combines [reference flights](../../scripts/flight-baseline.ts) with [synthetic stacks](../../scripts/benchmark-structure.ts) of 10 to 1,000 instances on a single rigid body. The first script reports milliseconds per 600 ticks. The second reports median, p95 and maximum milliseconds per operation or labeled batch. Heap deltas after collection can be noisy. Neither script measures rendering.

## Can aerodynamics reuse the structural geometry?

Run `node tests/harness/aerodynamics.ts` on Node 24. The experiment samples a simplified transverse force at each fin using its installed angle, current bend and an imposed flow at 20 kPa. It sums the moments about the current center of mass. Flight still advances with the production solver. The probe never feeds forces back into motion or failure, so these checks establish cache consistency only.

- Move a fixed amount of propellant between two tanks in 101 splits. Compare each live state with a fresh craft built through the editor's tank fill function. Both use the same probe. The fixture changes tank contents directly, bypassing pump rates.
- Check fresh and cached loads at every step of a ten-second burn and three short failure cases, then stage each craft. The reported change count tracks model identity before staging. The stale control uses launch mass properties with final bend to isolate the error from freezing the center of mass.
- Compare the current flight step alone (`baseline`), adding a freshly compiled structure and probe (`fresh`), reusing the existing structure (`reuse`), and caching fin directions and translating the summed moment from the nose (`prepared`). Each probe also calls the production mass calculation again. An integrated solver could share the mass sample for the same instant.

The timing rows report median and p95 of 28 batch averages in microseconds per step after eight warmup batches. Each batch advances one synthetic stack for 60 steps. Order rotates between batches. Initial construction, correctness checks, staging and fin loss are outside the timed runs. Compare modes within a run on an idle machine. These numbers exclude rendering and do not measure individual worst-case frame times.

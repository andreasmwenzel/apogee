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

## Timestep sensitivity in actual flight

Run `node tests/harness/aero-sweep.ts` to coast an inclined vehicle for four seconds at 251 initial speeds. Compare lost root IDs, first failure times and final pitch at 60, 120 and 240 Hz. The production solver can refine intervals when a damaged root is loaded. The sweep reports discrepancies near the boundary rather than assuming every possible starting speed must yield the same loss count at the cutoff.

## Production flight cost

Run `node tests/harness/flight-cost-runner.ts` for Node or append `--chrome` for an isolated desktop browser. Both run the same session clock without rendering. The table reports median microseconds per tick over 15 batches after six warmups. Air and orbital coast batches run 120 ticks each. Maximum warp batches run two ticks and assert that each advanced 100,000/60 simulated seconds on average. A 664-fin stack is a synthetic 1,000-part stress case. Costs include thermal sampling and fuel burn where applicable, but exclude craft construction, saves and drawing.

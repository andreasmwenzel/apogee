# What does a breakup cost?

18 December 2026 UTC · Node 24 · commit `0e0b495` · one machine, one run per population.

A server can afford dozens of coasting pieces on this machine. The expensive moment is the first pileup. Keep intact connected sections together, spend contact work on pieces that can still reach something, and interrupt warp during the pileup. Start the next playtest with 32 simultaneously contacting bodies as a stress target. This is a measurement target, not a deletion rule.

## Eight pilots with dispersed debris

Run `node tests/harness/launch/breakup-cost.ts`. The first five rows time a 60 Hz game room with 10 Hz replication, serializing JSON for all eight recipients in memory. One carrier owns a synthetic grid of identical spent stages. Each moves under flight physics and can strike other pilots. They miss in this trial. The game currently omits stage-to-stage contacts. The separate pair timing in the runner assumes parallel axes and zero relative motion. It is excluded from the room times.

| Pieces | Mean ms | p95 ms | p99 ms | Largest warmup packet, bytes | Mean kB/s per pilot |
| -----: | ------: | -----: | -----: | ---------------------------: | ------------------: |
|      0 |   0.082 |  0.160 |  0.431 |                         4542 |                  12 |
|     16 |   0.122 |  0.222 |  0.536 |                        12037 |                  13 |
|     32 |   0.149 |  0.253 |  0.609 |                        19520 |                  14 |
|     64 |   0.215 |  0.300 |  0.825 |                        34477 |                  16 |
|    128 |   0.359 |  0.456 |  1.227 |                        64407 |                  20 |

Discard 120 warmup ticks for timing and throughput, then measure 600 ticks. The packet maximum covers warmup only. Remote pilots receive initial conditions on geometry revisions. Owner checkpoints still carry the live bodies. Mean throughput averages across pilots and hides that asymmetry. This excludes initial fragmentation CPU, real transport, packet loss, rendering and other server activity. A 34 kB burst can still queue behind control updates on a slow connection.

## Dense contact proxy

The last four rows time one planar chamber solve with an eight-column grid of T-12 tanks at 20% fill moving inward. Recreate the same initial contact each time. Discard 12 of 72 runs. This isolates simultaneous contact cost. It does not simulate a 3D station breaking apart, network replication or a complete server tick.

| Tanks | Contacts | Mean ms | p95 ms |
| ----: | -------: | ------: | -----: |
|    16 |       22 |   1.211 |  1.506 |
|    32 |       52 |   2.890 |  3.586 |
|    64 |      112 |   6.495 |  8.411 |
|   128 |      232 |  14.094 | 20.695 |

A 60 Hz tick allows 16.67 ms for everything. Even the 64-tank case could overrun that budget at 4× if repeated four times. Rejecting unreachable probes before detailed contact reduced the mean from 8.12 to 6.50 ms at 64 tanks and 21.19 to 14.09 ms at 128 in these runs. The 375 results from `node tests/harness/chamber/strikes.ts` matched byte for byte before and after that change.

## Powered crossing

Run `node --test tests/separation.test.ts`. A carrier jettisons two B-18s one second into the trial, then closes its throttle. One strikes the crossing vehicle at about 45.9 m/s with 17.5 tonnes remaining. Its twin keeps burning. Initial positions and velocities are test fixtures. The simulation determines contact and damage.

![Before separation](separation/booster-050.webp)
![Motors continue burning after release](separation/booster-130.webp)
![One motor strikes the other rocket](separation/booster-175.webp)

The rupture model assigns 5% of residual impact energy to axial separation with opposing impulses. This is a provisional tuning value. There is no propellant detonation or pressure-wave model. Ground crush timing follows the remaining speed after each part fails. Ordinary wreck pieces still use a short local replay and cannot deliver secondary hits. Test a 3D cluster with repeated impacts and delayed clients before choosing a production limit.

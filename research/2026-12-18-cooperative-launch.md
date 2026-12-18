# Eight pilots on one clock · 2026-12-18 UTC

**Decision.** Keep acknowledgments at 10 Hz for now. Test a reduced update rate for distant vehicles. One launch saved 23% of the observer's outbound stream with no stale tracks and 1.8 cm p95 position error. Lowering the entire stream to 2 Hz also delayed the controls and froze remote tracks. The next uncertainty is clock alignment between actual machines.

## Virtual transport

Tested commit `9f07cbfc09a8f0c2cb9d014e85ae42f3e182ee40`, Node 24.22.1. From a clean checkout after `npm ci`, run `npm run --silent simulate --` with each row's arguments. Defaults are 8 ships, 30 seconds, 10 Hz, seed 42, 60 ms round trip, ±10 ms one-way jitter and 0.5% snapshot loss probability. See the [method and switches](../tests/harness/launch/README.md). Every row acknowledged 15 commands. These 1× trials exclude browser clock estimation, local prediction and correction, and warp. Each remote position sample compares a single track with the authoritative position at the same tick.

| Extra arguments                                    | JSON B/s | p95 ack ms | p95 error m | Stale / samples | Drops |
| -------------------------------------------------- | -------: | ---------: | ----------: | --------------: | ----: |
| `--linear`                                         |    27890 |        133 |     0.06252 |       0 / 12558 |     0 |
| None                                               |    27890 |        133 |     0.00384 |       0 / 12558 |     0 |
| `--adaptive`                                       |    21420 |        133 |     0.01778 |       0 / 12558 |     0 |
| `--hz 2`                                           |     6972 |        533 |     0.90857 |     539 / 12383 |     0 |
| `--adaptive --latency 150 --jitter 30 --loss 0.02` |    21421 |        267 |     0.04629 |       0 / 12544 |     3 |
| `--adaptive --latency 300 --jitter 80 --loss 0.05` |    21787 |        500 |     0.11937 |      27 / 12530 |    11 |
| `--formation --adaptive`                           |    12890 |        133 |     0.00006 |       0 / 12558 |     0 |
| `--formation --linear`                             |    20002 |        133 |     0.03754 |       0 / 12558 |     0 |

The adaptive launch spent 0.157 ms at p95 on all eight physics updates plus one recipient's packet preparation when due. No measured tick exceeded 16.67 ms. This omits seven recipients, real network I/O, browser work and scheduling. Timing is machine-dependent. The fixture varies throttle but has no evasive maneuvers. Formation starts at 500 m separation in circular orbits. Its small extrapolation error says little about docking. A 10 ms clock offset alone at 2 km/s translates to 20 m along track. A real WebSocket stalls on retransmission. Dropping whole snapshots only probes missing updates.

## Physics controls

Same commit and defaults. One disabled system per run, using `--disable` followed by the name. The observer's peak altitude and final hull temperature are sanity checks for the controls. The short ascent provides little information about long-term thermal balance.

| Disabled         |  Peak m |  Hull K |
| ---------------- | ------: | ------: |
| None             | 3690.76 | 286.234 |
| `noAirForces`    | 3775.73 | 286.353 |
| `noFinResponse`  | 3690.76 | 286.230 |
| `noEntryHeat`    | 3690.76 | 284.918 |
| `noExternalHeat` | 3690.76 | 286.108 |

## Real browser transport

Tested commit `404b8982b298b9abf80658e9e173f56ba6d0c96d` with `npm run test:lab` and `npm run test:lab -- 4`. Both passed with eight isolated Chrome contexts connected to one local Node process over WebSockets. Checked room-wide physics reset, steering ownership with 150 ms injected round trip, warp veto during thrust, formation start, acceleration and host departure. The second run throttles Chrome's main threads only. This checks behavior under load. It does not establish frame rate, real internet latency or minimum hardware. No public deployment or hosted saves were involved.

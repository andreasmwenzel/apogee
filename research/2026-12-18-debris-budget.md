# Eight pilots and an orbital debris field

18 December 2026 UTC · Node 24.22.1 · Linux · baseline `fd1944a` · optimized and experimental `facfa89`

## What the room does

The [runner](../tests/harness/launch/debris-budget.ts) starts eight real cooperative sessions in circular orbit, 500 m apart. Each pilot steers twice a second. The field consists of spinning, unpowered copies of an engine from the three-pilot crossing, distributed evenly among the pilots and displaced out of their orbital plane. Every piece advances at 60 Hz and checks the other seven ships. The room publishes at 10 Hz and serializes each recipient's JSON separately.

These trials isolate sustained load after separation. They exclude fragment-to-fragment contacts, new breakups, the cost of damaging a target, atmospheric drag, WebSockets, accounts and rendering. The room currently checks debris against other pilots' ships only. Beyond 1,024 pieces the synthetic field exceeds the restore limit of 128 releases per pilot. A successful run at that scale says nothing about restoring such a flight.

The [launch lab guide](../tests/harness/launch/README.md#debris-server-budget) describes the commands and fields. Timings below are medians of three run means on one pinned logical CPU, with 60 warmup ticks and 300 measured ticks per trial. The first full broadcast falls in warmup. The experimental column sends it as usual, then omits debris from owner checkpoints. This gives a lower bound while the field coasts without changes. Live clients would need an independent debris history to retain those objects through corrections.

## Where the time goes

| Pieces | Original ms/tick | Optimized ms/tick | Experiment ms/tick | Optimized CPU, % of one core | Optimized checkpoint tick, ms |
| -----: | ---------------: | ----------------: | -----------------: | ---------------------------: | ----------------------------: |
|      0 |            0.260 |             0.289 |              0.259 |                         1.74 |                          0.83 |
|     32 |            0.603 |             0.563 |              0.510 |                         3.13 |                          2.43 |
|    128 |            0.779 |             0.597 |              0.535 |                         3.57 |                          3.58 |
|    512 |            2.958 |             0.970 |              0.698 |                         5.50 |                          6.71 |
|  1,024 |            5.680 |             1.737 |              1.232 |                        10.42 |                         12.76 |
|  2,048 |           10.470 |             3.043 |              1.960 |                        18.27 |                         23.83 |
|  4,096 |           20.613 |             5.739 |              3.804 |                        34.50 |                         45.70 |

The machine was busy with browser tests during these runs. Small differences at low counts are noisy. At 1,024 pieces, flight fell from 1.79 to 0.54 ms and remaining room work from 3.30 to 0.61 ms. Publication and JSON still consumed about 0.58 ms per tick averaged across the run. All eight pilots acknowledge inputs together, so that work clusters on 15 checkpoint ticks out of 300. At 4,096 pieces, excluding unchanged debris reduced the mean checkpoint tick from 45.70 to 4.79 ms. Even that experiment took about 159 ms to publish the initial field to eight recipients.

The original CPU profile at 2,048 pieces pointed to released-body contact checks and repeated orbital measurements. A conservative test now rejects pairs whose relative sweep stays beyond the same face of an enclosing box. Only plausible contacts need a rotated shape and the detailed solver. Spent bodies in vacuum keep the same gravity integration, spin and step size. They skip orbital elements, wind and drag when the endpoint clears all terrain. Powered bodies, atmospheric motion and possible ground contact keep the general calculation.

The tests exercise a crossing from outside one face to beyond the opposite face in a single tick and compare a spinning fragment with the full calculation through atmospheric entry. Five crossing variants over 690 ticks each also produced identical hashes of sampled positions, releases and wreck state before and after the optimization.

## Scheduling and cost

For a paced sweep, pin Node to one logical CPU and pass `--paced 128 1024 4096`. Repeat under a Linux user scope with `CPUQuota=25%` and `CPUQuotaPeriodSec=20ms` (5 ms every 20 ms). Each cell gives late finishes out of 300 followed by wall seconds to advance five simulated seconds. The deadline is 16.67 ms after the scheduled start.

| Pieces |     One CPU |  Quarter CPU | Quarter CPU, experiment |
| -----: | ----------: | -----------: | ----------------------: |
|    128 |  0 / 4.99 s |  14 / 4.99 s |             13 / 4.99 s |
|  1,024 |  8 / 5.01 s |  26 / 5.00 s |              1 / 4.99 s |
|  4,096 | 57 / 5.04 s | 226 / 7.76 s |           242 / 11.28 s |

These single runs show the effect of scheduling stalls. A process can catch up after missing individual deadlines. The quota can also suspend a task mid-tick. Host load changed as concurrent browser tests ended during the experiment. The 4,096-piece experiment ran slower even with smaller packets, with 16.42 ms spent in flight alone versus 1.68 ms in the tight loop. An earlier quarter-core experimental run finished the same count in 5.12 s. Treat these as stress observations, with no reliable conversion from a local CPU quota to a VPS. I would test one room on one sustained vCPU before trying to share it across rooms.

## What crossed the relay

A separate, temporary probe used Tailscale's Go DERP client with two ephemeral keys on this machine. Each message replicated one recipient's JSON **length** from a six-second trace using numbered chunks of up to 1,200 synthetic bytes. Both the outbound transfer and the completion acknowledgement passed through an external relay. No game data or identity was sent in the payload. The probe used neither the game's WebSocket transport nor WireGuard or TCP retransmission inside the tunnel. It tests a single stream, independent of server CPU load.

| Pieces | First update, kB | First acknowledgement, ms | Subsequent p50 / p95, ms | Steady JSON, kB/s per pilot |
| -----: | ---------------: | ------------------------: | -----------------------: | --------------------------: |
|      0 |              4.5 |                        82 |                  69 / 80 |                          20 |
|     32 |             19.9 |                       103 |                  69 / 81 |                          26 |
|    128 |             65.7 |                       161 |                  64 / 75 |                          43 |
|    512 |            248.7 |                       290 |                  70 / 90 |                         111 |
|  1,024 |            492.8 |                         — |                        — |                         202 |
|  2,048 |            981.0 |                         — |                        — |                         385 |
|  4,096 |          1,957.4 |                         — |                        — |                         750 |

The first four trials received all 60 acknowledgements each. On the same connections the remaining trials received none by the measurement cutoff (550 ms after each final send). One missing chunk suppresses a whole acknowledgement. A fresh connection delivered the 1,024-piece first update in 376 ms and all ten subsequent updates plus a small control. The failure in the longer sequence remains unexplained. These data cannot establish a DERP size limit, packet loss rate or real game latency.

## Next experiment

Keep one authoritative room on a single simulation worker and isolate accounts from that worker. Give released bodies stable room IDs. Send a compact spawn batch once, then corrections on hits, burns and removal, with occasional reconciliation. Bound initial synchronization in chunks and prioritize nearby threats over distant scenery. Keep checkpoint recovery for joins and missed updates. Measure a busy breakup and reconnect together on the intended VPS before sizing rooms.

At 1,024 pieces, eight pilots currently cost about 1.62 MB/s outbound before transport overhead. With unchanged debris omitted the fixture costs about 0.16 MB/s, but the initial broadcast still costs about 3.94 MB across the room. Simply lowering the debris tick rate would leave both network costs intact. Keep close sweeps at 60 Hz. If CPU remains limiting, test longer ballistic steps only for distant inert debris with conservative bounds for its next encounter or atmospheric entry.

# Persistent debris in an eight-pilot room

18 December 2026 · Node 24 · [Reproduction](../tests/harness/launch/README.md#debris-stress-experiments)

**Keep orbital hazards, bound the updates and budget a full core for the next playtest.** A 1,024-piece room met most 60 Hz deadlines on one local logical CPU. A strict quarter-core quota struggled. This is a local sizing trial. A rented server and eight independent connections still need a playtest.

## What changed

- Heating at `3ac5fb8` added about 0.18 ms per step for 1,024 synthetic pieces in air (median of three runs, 0.91 to 1.09 ms). Vacuum skips the heat calculation and preserves any previous temperature. An exposed engine released at 47 km at 750 m/s downward with 5,200 m/s horizontal speed reached 960 K after 24.93 s. At 2,300 m/s it peaked at 408 K. These are engineering test cases using one thermal material.
- Orbit propagation at `6a173be` reduced two-hour position error at 200 km over Terra from 9.40 km to 9.6 mm against the circular solution. The [old experiment](2026-12-18-debris-stress.md) bypassed the cleanup timer. The current solver used the production settings. Across Node, Chrome and Firefox, matched six-tick calls differed by at most 0.004 mm at sampled times. Changing from one to six ticks per call changed position by up to 9.6 mm.
- Replication at `0ec30d2` keeps debris outside pilot checkpoints. The server sends initial conditions, changes and removals per recipient, with periodic corrections. Clients reconstruct the field. A subsequent review aligned the wake-up bounds with the collision bounds for wide hulls.

## Where the time went

A pinned process ran the production room, contact solver and JSON encoder for eight pilots. The [baseline](2026-12-18-debris-stress.md) used 60 warmup ticks. The new sender distributes initial sync over several seconds, so the new stress run used 300 warmup ticks before measuring 300 ticks. These are single follow-up runs. Bytes cover all eight recipients before transport overhead.

| Scenario                    | Old peak kB | New peak kB | New mean physics ms | New p99 total ms |
| --------------------------- | ----------: | ----------: | ------------------: | ---------------: |
| 1,024 dispersed             |         519 |          28 |                0.41 |             3.26 |
| One hit among 1,024         |       3,950 |          34 |                0.78 |             7.79 |
| Stage with 1,008 present    |       3,947 |         115 |                0.46 |             3.40 |
| Replace a pilot among 1,024 |       3,460 |          52 |                0.66 |             7.93 |
| 1,024 within 8 to 15 m      |         482 |          28 |                2.28 |             9.40 |
| 1,024 in air                |         529 |          38 |                1.67 |             4.59 |

The close cloud caused no hits. It measures the cost of keeping nearby bodies active. The one-hit case crossed a ship at 120 m/s. A dense station fracture and debris-to-debris contacts are outside this test. At real time, distant pieces still advance at 60 Hz. They skip detailed contact work. Kepler propagation handles longer clear intervals.

The paced 60-second trial staged 16 boosters, steered twice per second and replaced a pilot at 30 seconds. The room retained 1,024 pieces, up from 896. Aggregate outbound traffic fell from 1,633 to 305 kB/s. Total p99 fell from 34.21 to 11.21 ms and late ticks fell from 178 to 17 of 3,600. The slowest tick still took 29.77 ms. CPU demand was similar (17.9% and 18.2% of one core). Smoothing the peaks was the main gain.

## Hosting limits

The separate debris-budget runner used dispersed pieces with steering and no collisions. After initial sync, five-second measurement windows between corrections averaged 20 kB/s per pilot across all four sizes. The 30-second correction cycle and new arrivals add traffic over a full minute.

| Pieces | Unpaced mean tick ms | Unpaced p99 ms | Late under 25% quota, out of 300 |
| ------ | -------------------: | -------------: | -------------------------------: |
| 32     |                 0.29 |           4.13 |                         untested |
| 128    |                 0.21 |           3.13 |                         untested |
| 1,024  |                 0.51 |           3.73 |                               58 |
| 4,096  |                 1.53 |           5.16 |                              228 |

The quota allowed 5 ms of CPU every 20 ms on one logical CPU. Run the budget harness with `--paced 1024 4096` under a scope with `CPUQuota=25%` and `CPUQuotaPeriodSec=20ms`. Five simulated seconds took 5.42 and 8.63 wall seconds respectively. A quota can stall the process mid-tick. The first 4,096-piece publication also took 56 ms without a quota in a cold run. The 16 KiB target limits bytes per recipient per publication. It does not bound scheduling work. An oversized design can travel alone.

## Delivery and correctness

The link harness serialized and decoded real messages. Its ordered 5 Mbit/s queue models delivery time separately, with optional seeded delays on 1% of 1,200-byte segments. It excludes TCP congestion, renderer cost and actual input latency.

- At 80 ms round trip, the first quiet update arrived after 173 ms and the full 1,008-piece field after 3.56 s. With delays, the p95 track gap was 105 ms. Waiting for every piece in the old first packet took about a second and held up the controls.
- At 150 ms round trip with delays, the affected pilot's contact packet arrived after 121 ms, down from 1,086 ms. The largest gap was 253 ms. A separate blocked-socket test received the motor hit on the first resumed publication after the owner left.
- A separate Tailscale DERP probe sent synthetic numbered chunks matching 136 packet lengths from the 1,024-piece run. Two temporary endpoints on the same machine used an external relay for both legs. All messages were acknowledged. The first took 115 ms, subsequent p50 and p95 were 69 and 82 ms. The probe carried no game state. This measures relay turnaround for one stream.
- The chained impacts stayed at ticks 168 and 498 across four physics configurations and six delivery configurations per case. The room alone resolves hits. A replacement pilot received all 1,024 original IDs.

## Next test

Measure a long room with repeated launches, including time spent building priorities, browser draw time during a close breakup and the delay to the first visible hazard. Try scheduling the next proximity check from a conservative approach bound. Keep a fast ship crossing the entire clearance zone in one tick as a regression test. An arbitrary count cutoff could erase the piece due to hit that ship.

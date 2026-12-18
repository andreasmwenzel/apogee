# Multiplayer debris under load

18 December 2026 UTC · Node 24.22.1 · Linux · code `d07bf81` · [reproduction](../tests/harness/launch/README.md#debris-stress-experiments)

**Prioritize localized updates.** One fragment hitting another pilot triggered 3.95 MB of outbound JSON across the room. Staggered expiry generated 43 field broadcasts in five seconds without a single collision. Propagating the same number of coasting fragments was relatively cheap.

## Eight pilots per room

A pinned Node process stepped real cooperative sessions and serialized each recipient separately. The trials injected spinning copies of a torn engine, distributed across the ships. Each cell is the median of three runs of 300 measured ticks after 60 warmup ticks. Timings include other load on the host. Rates are offered, uncompressed JSON before sockets, TLS or backpressure. The room column includes inputs, fixture actions, physics and contact detection. Total adds publication and serialization.

| Workload                    | Room mean ms | Total mean ms | Total p99 ms | Largest send MB | Tick at largest send ms |
| --------------------------- | -----------: | ------------: | -----------: | --------------: | ----------------------: |
| Stage with 0 pieces         |         0.17 |          0.20 |         3.37 |            0.10 |                    1.02 |
| Stage with 128              |         0.48 |          0.60 |         7.34 |            0.59 |                   13.05 |
| Stage with 1,008            |         0.66 |          0.87 |         6.85 |            3.95 |                   23.46 |
| Inject 500 and stage        |         0.47 |          0.59 |         3.98 |            1.96 |                   12.64 |
| Orbit with 1,024            |         0.56 |          0.71 |         6.55 |            0.52 |                    6.55 |
| One hit amid 1,024          |         1.08 |          1.35 |         8.36 |            3.95 |                   47.63 |
| Staggered expiry from 1,024 |         0.84 |          4.24 |        27.84 |            3.92 |                   22.85 |
| Replace pilot amid 1,024    |         0.72 |          0.91 |         6.17 |            3.46 |                   20.16 |
| Close cloud of 1,024        |         2.17 |          2.29 |         7.94 |            0.48 |                    7.94 |
| Air with 1,024              |         1.61 |          1.73 |         7.75 |            0.53 |                    7.79 |
| 2 rooms × 512               |         0.78 |          0.91 |         7.32 |            0.55 |                    7.36 |
| 4 rooms × 512               |         1.69 |          1.95 |        14.39 |            1.09 |                   14.69 |
| 8 rooms × 512               |         3.08 |          3.59 |        28.47 |            2.19 |                   28.79 |

- The staging trials released two boosters per pilot on the same tick. The burst trial injected 500 bodies and staged one pilot to invalidate geometry. It excludes solving a 500-part station fracture.
- The close cloud placed pieces 8–15 m off other pilots' tracks to exercise detailed proximity checks. It produced zero contacts. A separate shot intersected a ship at 120 m/s. The air case started at approximately 15 km with horizontal and downward speeds of 400 m/s.
- Expiry spread ages across the 120 s lifetime. The count fell from 1,016 after warmup to 973. The room sent 32.93 MB/s in aggregate versus 0.59 MB/s for quiet orbit. Each removal changes the room revision, so unrelated ships receive the remaining field again.
- Replacing one pilot discarded that pilot's 128 pieces, leaving 896. A new join does not recover a disconnected flight. Debris ownership matters to gameplay as well as bandwidth.
- Multiple rooms share one loop and start in phase, aligning checkpoint spikes. The 60 Hz deadline is 16.67 ms. These are stress measurements on one machine, not a VPS capacity guarantee.

A separate paced run put 1,008 pieces in one room, staged all eight pilots, steered twice per second and replaced one pilot at 30 s. It took 60.02 s to advance 60 s, using 22.5% of one core on average. The p99 tick took 34.6 ms. Including scheduler delays, 250 of 3,600 ticks finished over one tick past due, with zero resets of the 100 ms backlog guard. The process caught up between spikes. This timer approximates the hosted loop and excludes socket and account work.

## What a pilot would receive

The link runner serializes updates for the second pilot in a 1,008-piece room for ten seconds. A virtual 5 Mbit/s downlink applies the server's 256 KiB backlog gate and ordered delivery. Initial state is always sent in full. Hit latency is measured from the authoritative contact tick to the complete contact packet arriving. It excludes simulation time, rendering and uplink.

| Protocol experiment                                            | Hit delivery at 150 ms RTT | Expiry update gap p95 at 80 ms RTT |
| -------------------------------------------------------------- | -------------------------: | ---------------------------------: |
| Current JSON                                                   |                     936 ms |                             774 ms |
| Keep coasting pieces across checkpoints, resend all at contact |                     850 ms |                             107 ms |
| Also send only affected pieces at contact                      |                      83 ms |                   Same expiry rule |

The last two rows are size estimates. They omit unchanged pieces from messages and assume the receiver retains them and can identify changes. The last row keeps the struck piece and any newly detached pieces. Neither implements IDs, acknowledgements, recovery or a client decoder. Only current messages are restored. The restore timing excludes parsing and does not model replaying pending commands. The 83 ms estimate is an optimistic target. Initial synchronization still took 921 ms from trial start in quiet orbit, including the first 100 ms publication interval. With expiry, the current server skipped 86 of 100 sends versus three with retention. The 500 ms prediction horizon is shorter than the current p95 gap.

A separate sensitivity run added one RTT of ordered delay to any message with a simulated loss among 1,200-byte chunks (1% per chunk, seed 42). Current hit latency reached 1,086 ms. This simplified model excludes TCP congestion and retransmission bandwidth. No external relay was involved in these trials.

With a separate 500 ms outage, 150 ms RTT and ±30 ms jitter, the four-second network regression replay converged. Maximum local position corrections were 0.10 m during staging, 0.87 m during contact and 2.16 m during breakup. These scenarios use two pilots and no bandwidth cap.

## Secondary collisions and orbital accuracy

Follow-up checks at `110a933` separated four physics cases from six delivery cases each. The physics cases varied normal versus accelerated stepping up to 4× and the first two pilot slots. The first impact occurred at tick 168. A third ship was placed across the detached engine's path at tick 490 and struck at tick 498. Selected ship, stage, debris and wreck fields at tick 600 hashed identically. The room resolves fragment-to-ship contacts only.

For each physics case we tested 5, 10 and 30 Hz publication with the third recipient available or blocked until tick 530. The server published its contact notification exactly once, on the contact tick when available and after unblocking otherwise. Publication does not feed back into the solver. This checks server emission, without a client or transport.

Node, Chrome 159 and Firefox 162 each ran the same circular orbit with both one-tick and six-tick calls. The solver subdivides each six-tick call into six 1/60 s steps. At 119 seconds and every minute through two hours, the maximum measured position difference was zero for both matched-batch comparisons between runtimes and comparisons between batch sizes within each runtime.

Agreement between clients alone misses integration error. Compared with a closed-form circular orbit 200 km above Terra, the current gravity step drifted 0.85 m at 119 s, 5.14 m at 300 s and 9.40 km at two hours. A harness-only velocity Verlet step at the same frequency drifted 0.0096 m at two hours. The default lifetime is 120 s. The extended test bypasses that limit and models no impacts, drag or thrust. It does not establish the alternative's CPU cost or suitability for live encounters.

## Recommendation

Give each release a stable room ID and expiry tick. Keep collision decisions on the server. Send a pilot's correction and the affected pieces immediately, then synchronize distant debris in bounded chunks. Preserve hazards when a pilot leaves. Test reconnect recovery and constrained links against the actual decoder before changing physics frequency. Evaluate the gravity step separately before extending object lifetime.

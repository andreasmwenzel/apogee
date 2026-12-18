# Cooperative launch lab

Use Node 24 and `npm ci`. Run `npm run lab` and open the printed local URL in two to eight tabs. This disposable development server binds to loopback. Keep it local. It has no account system, persistence or production admission controls. The first connected pilot hosts. Closing that tab passes control to the oldest remaining connection. New pilots wait for a group restart. Close every tab to discard the mission.

**Launch all** starts stock vehicles 100 m apart with 1 m clearance above sampled terrain. **Start formation** places them 500 m apart in a circular orbit. The altitude lanes use a shared vertical scale. Range is three-dimensional. Steering stays engaged until Neutral. Each pilot controls their throttle, pitch and stage. Use the delay selector to add round-trip latency to that tab. Acknowledgment includes waiting for an update. Correction compares predicted and authoritative positions at matching flight times. It includes differences in when a command takes effect. At 1× the browser can predict all ships ahead by the configured uplink delay so an immediate input lands near its predicted tick. Disable that option to compare. This uses known injected delay, not measured internet clock synchronization.

The host can disable air forces, fin response (including contact heat), atmospheric heating or external radiation for the next restart. Reset defaults and restart to restore normal flight. Disabling external heat leaves solar electricity enabled. Air density still affects engine performance and joint pressure with air forces disabled.

The server repeats the game's fixed steps at 1–4×. Experimental 10× repeats those steps with an all-ship coast check. Any thrust, low orbit, atmospheric flight, impending orbital boundary or close pass interrupts it. A timed stop 30 seconds ahead exercises maneuver timing. The lab uses the same room, contact solver, replication and owner prediction as the game. The lab adds a run number and experiment settings to each update. Its controls omit maneuver planning, rails acceleration and docking. The diagram uses one tilt angle. Controls and the simulation run independently of the normal game's debug panel.

Run `npm run test:lab` for an isolated Chrome session with eight browser contexts on real local WebSockets. Append `-- 4` for a fourfold Chrome CPU slowdown on each tab. Node and the operating system remain unthrottled. Run `node --test tests/launch-lab.test.ts` for simulation and protocol checks.

## Repeatable network trials

```sh
npm run simulate -- --players 8 --seconds 30 --seed 42 --adaptive
npm run simulate -- --latency 150 --jitter 30 --loss 0.02 --hz 10 --linear
npm run simulate -- --formation --adaptive
npm run simulate -- --disable noExternalHeat --disable noFinResponse
```

Use `npm run --silent simulate` for one JSON object. Defaults are eight pilots, 30 seconds, seed 42, 60 ms round trip, ±10 ms uniform jitter per direction, 0.005 probability of dropping an outbound update and 10 Hz. Choose 2–8 pilots, 2–600 seconds, 2/5/10/15/20/30/60 Hz. Other switches are `noEntryHeat` and `noAirForces`. Omit all disable flags for production physics. A remote landing, failure or observed frame mismatch excludes that ship from further comparisons. The JSON reports the excluded count.

The configurable virtual trial measures remote estimates at 1×. It runs owner prediction with a known clock. Use the regression suite below to measure reconciliation and warp. The virtual transport rounds delays to ticks, preserves delivery order and discards whole state messages. It does not emulate TCP retransmission. One observer changes throttle every two seconds while other pilots vary their burns. Formation pilots coast. Compare estimates to the same authoritative tick assuming perfect knowledge of server time. Include stale estimates in the error distribution and count them separately. Extrapolation freezes after half a simulated second. Use `--linear` to omit acceleration estimated from consecutive velocities. The browser uses `--adaptive` behavior at 10 Hz. Experimental 10× warp publishes at 30 Hz so one interval fits the prediction window on loopback. Latency still consumes ten times as much simulated time at that rate. At 1× it reduces distant tracks to roughly 5 Hz outside 200 m plus one second of relative speed, with exceptions for events and checkpoints.

Bytes count uncompressed outbound JSON for one observer before loss. Tick timings include the whole fleet and one observer's packet construction and serialization. They exclude sockets, other recipients, rendering and prediction. For research, run from a clean commit, record its hash, UTC date, arguments and limitations in a dated report under `research/`. Keep reports anonymous.

## Reproduce the network suite

`npm run test:cooperative` exercises ten scenarios across five ordered links and three seeds. The guest receives serialized production updates. Its inputs and the outbound updates queue independently and share an outage beginning at frame 42. Delayed messages remain in order. The separate configurable trial above can discard whole packets for experiments.

`npm run --silent benchmark:cooperative` emits one JSON report. The eight-pilot trial measures a minute of launch at 1× with alternating throttle every 30 frames. The first 300 frames warm up the engine. Timing percentiles and misses cover the remaining 3,300 frames. CPU time and bytes include warmup. Total tick time includes serialization for all eight recipients. No socket or renderer runs.

The second part reports four seconds per scenario with seed 42. Position errors are in metres and relative velocity error is in metres per second. Compare each observation with the authority at the same tick, including intermediate accelerated ticks. `freshP95` excludes stale tracks. `remoteP95` includes frozen positions after the prediction window expires. `unmatched` counts frames when the remote vessel or primary differs. `missing` counts owner samples without matching truth. `lastDivergence` is the last display frame with a pending command or position error over one micrometre. Reconciliation times are p50, p95 and p99 in milliseconds. The tests compare the predicted checkpoint at frame 233 with same-tick authority before the full update at frame 240.

Record a local prediction trace and replay it without running the room again. Use a new file for each recording. The trace contains the guest's inputs, advance targets and incoming packets. It reproduces owner prediction, including any pending commands. Re-run the scenario for authority and observer metrics.

```sh
npm run replay:cooperative -- /tmp/burst.json burst interrupted 42
npm run replay:cooperative -- /tmp/burst.json
```

Choose `group`, `staggered`, `stage`, `initialPilotBytes`, `warp`, `boundary`, `formation`, `contact`, `breakup`, `replacement` or `departure`. The link can be `local`, `good`, `remote`, `poor` or `interrupted`. The last two stall for 500 ms and two seconds respectively.

## Record a shared launch

Run `node tests/harness/launch/film.ts .scratch/launch.mp4` with an existing output directory, Chrome and FFmpeg with libx264. Choose a new filename for each run. The harness renders a silent 34-second MP4 at 30 frames per second. It uses the game's room authority, stock parts and Canvas renderer. Three synthetic pilots opt in, launch together and stage at fuel exhaustion. The opening countdown holds the initial state. The first six seconds of ascent run at real time, then three tracking cameras show the same ticks at 4×. The crossing times on screen mark the first displayed frame above Terra's atmosphere. The script fails if a rocket is lost or misses space. This is a suborbital ascent test and does not exercise network timing.

For a real outbound application message from an eight-ship room, run `node tests/harness/launch/room.ts --packet`. At tick 12 the roster contains all pilots. Only nearby tracks need a fresh update on this tick. Room rate is a time multiplier, while each track's rate is angular velocity. Track positions are in metres relative to the body's centre and velocities are in metres per second. An owner checkpoint or a change in vehicle geometry produces a larger message.

The contact pair closes at 4 m/s and rebounds intact. Breakup repeats the 10 m/s approach and measures both noses through pod separation, since the base reference moves when hardware falls away. Both trials check the complete corrected checkpoint.

## Detached stages and breakup cost

Run `node --test tests/separation.test.ts` for a powered orbital crossing, loss of the carrier, save and restore, and impact response. Run `node tests/harness/launch/breakup-cost.ts` for eight pilots with dispersed stages followed by a separate packed chamber test. See the [measurements and limits](../../../research/2026-12-18-physical-separation.md).

## Debris server budget

Run the room and its actual replication code with eight steering pilots and a synthetic field of spent engines. Supply room totals or omit them for the full sweep. No socket or network access is needed.

```sh
node tests/harness/launch/debris-budget.ts 0 32 128 512 1024 2048 4096
node tests/harness/launch/debris-budget.ts --paced --trace 128 1024
```

- Each trial warms up for at least 300 ticks (one publication per 24 pieces for large fields) and measures 300. Arrays give mean, p95, p99 and maximum milliseconds. `flight` covers all eight sessions. `room` covers remaining room work including contact checks. `snapshot` covers publication excluding `json` serialization and byte counting. `full` covers ticks where at least one recipient received a checkpoint, counted in `checkpointTicks`. `ordinary` covers all remaining ticks. Empty groups return null.
- `initialPilotBytes` is the first recipient's initial bytes during warmup. `initialRoomTickMs` measures the whole eight-pilot tick. `kBpsPerPilot` averages subsequent uncompressed outbound JSON per pilot over five simulated seconds. `--trace` prints the first pilot's update sizes and tick indices, including warmup. `hasCheckpoint` flags a checkpoint for any pilot on that tick.
- `realtimeCorePct` is process CPU demand per five seconds of simulation as a percentage of a single core. `wallMs` is measured wall time in ms. `--paced` approximates the server timer. `elapsed` includes scheduling delay, `late` counts finishes over one tick past due, and `skips` counts clock resets after falling over 100 ms behind.
- The multiplayer feed is independent of the solo checkpoint limit of 128 pieces per flight. These are server stress tests. See the [measurements and limitations](../../../research/2026-12-18-debris-budget.md).

## Debris stress experiments

Use Node 24. Run the timing trials separately from builds and other CPU benchmarks. On Linux, prefix the first two commands with `taskset -c` and an available logical CPU number to constrain the whole process.

```sh
node tests/harness/launch/debris-stress.ts
node tests/harness/launch/debris-stress.ts --paced
node tests/harness/launch/debris-link.ts
node tests/harness/launch/debris-chain.ts
node tests/harness/launch/debris-drift.ts
```

- Stress runs use the room, solver and JSON publication path with synthetic fragments. The first command runs five simulated seconds per case after five seconds of warmup so the first field has arrived. The paced run includes simultaneous staging, steering and one pilot replacement over 60 seconds. Each timing covers every room on that tick. `peak` is the largest aggregate send by bytes. `totalKBps` covers all recipients. `revisions` counts shape packets to pilot one across rooms. `late` and `resets` only apply when paced.
- Link estimates delivery from serialized sizes on a virtual ordered connection. The real decoder and prediction path consume each packet. The virtual link only schedules the arrival times reported in the output. The last three cases use the existing network replay with a half-second outage.
- Chain asserts that a released booster hitting a second ship and the resulting engine hitting a third produce matching outcomes with different publication rates, blocked sends, pilot order and clock rates.
- Drift requires local Chrome and Playwright Firefox (`npx playwright install firefox`). It opens disposable browser contexts and compares orbital positions with Node and an analytic circular orbit. It runs for two simulated hours with production settings.

See the [persistent room results](../../../research/2026-12-18-room-debris.md) and the [earlier stress report](../../../research/2026-12-18-debris-stress.md) for the workload, units, limitations and results.

## Incremental entry forecasts

Run `node tests/harness/launch/forecast.ts` in Node 24. Pin the process to one logical CPU for timing. The first trial advances 1,024 dispersed fragments for 300 ticks after 90 warmup ticks, with eight observer positions. It times propagation and clearance checks only. Zero grants forces local physics. The drop trials compare peak separation and temperature error until the first failure or 120 seconds. The exposure sweep assumes steady sunlight, a starting temperature of 285 K and an unshielded hull without radiators.

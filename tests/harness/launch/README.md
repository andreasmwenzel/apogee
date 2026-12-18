# Cooperative launch lab

Use Node 24 and `npm ci`. Run `npm run lab` and open the printed local URL in two to eight tabs. This disposable development server binds to loopback. Keep it local. It has no account system, persistence or production admission controls. The first connected pilot hosts. Closing that tab passes control to the oldest remaining connection. New pilots wait for a group restart. Close every tab to discard the mission.

**Launch all** starts stock vehicles 50 m apart with 1 m clearance above sampled terrain. **Start formation** places them 500 m apart in a circular orbit. The altitude lanes use a shared vertical scale. Range is three-dimensional. Steering stays engaged until Neutral. Each pilot controls their throttle, pitch and stage. Use the delay selector to add round-trip latency to that tab. Acknowledgment includes waiting for an update. Correction compares predicted and authoritative positions at matching flight times. It includes differences in when a command takes effect. At 1× the browser can predict all ships ahead by the configured uplink delay so an immediate input lands near its predicted tick. Disable that option to compare. This uses known injected delay, not measured internet clock synchronization.

The host can disable air forces, fin response (including contact heat), atmospheric heating or external radiation for the next restart. Reset defaults and restart to restore normal flight. Disabling external heat leaves solar electricity enabled. Air density still affects engine performance and joint pressure with air forces disabled.

The server repeats the game's fixed steps at 1–4×. Experimental 10× repeats those steps with an all-ship coast check. Any thrust, low orbit, atmospheric flight, impending orbital boundary or close pass interrupts it. A timed stop 30 seconds ahead exercises maneuver timing. This lab has no maneuver planner, rails acceleration, collisions or docking. The diagram uses one tilt angle. Controls and the simulation run independently of the normal game's debug panel.

Run `npm run test:lab` for an isolated Chrome session with eight browser contexts on real local WebSockets. Append `-- 4` for a fourfold Chrome CPU slowdown on each tab. Node and the operating system remain unthrottled. Run `node --test tests/launch-lab.test.ts` for simulation and protocol checks.

## Repeatable network trials

```sh
npm run simulate -- --players 8 --seconds 30 --seed 42 --adaptive
npm run simulate -- --latency 150 --jitter 30 --loss 0.02 --hz 10 --linear
npm run simulate -- --formation --adaptive
npm run simulate -- --disable noExternalHeat --disable noFinResponse
```

Use `npm run --silent simulate` for one JSON object. Defaults are eight pilots, 30 seconds, seed 42, 60 ms round trip, ±10 ms uniform jitter per direction, 0.005 probability of dropping an outbound update and 10 Hz. Choose 2–8 pilots, 2–600 seconds, 2/5/10/15/20/30/60 Hz. Other switches are `noEntryHeat` and `noAirForces`. Omit all disable flags for production physics. A remote landing, failure or observed frame mismatch excludes that ship from further comparisons. The JSON reports the excluded count.

The virtual trial measures remote estimates at 1× only. It omits browser clock estimation, local corrections, input replay and warp. The virtual transport rounds delays to ticks, preserves delivery order and discards whole state messages. It does not emulate TCP retransmission. One observer changes throttle every two seconds while other pilots vary their burns. Formation pilots coast. Compare estimates to the same authoritative tick assuming perfect knowledge of server time. Include stale estimates in the error distribution and count them separately. Extrapolation freezes after half a simulated second. Use `--linear` to omit acceleration estimated from consecutive velocities. The browser uses `--adaptive` behavior at 10 Hz. Experimental 10× warp publishes at 30 Hz so one interval fits the prediction window on loopback. Latency still consumes ten times as much simulated time at that rate. At 1× it reduces distant tracks to roughly 5 Hz outside 200 m plus one second of relative speed, with exceptions for events and checkpoints.

Bytes count uncompressed outbound JSON for one observer before loss. Tick timings include the whole fleet and one observer's packet construction and serialization. They exclude sockets, other recipients, rendering and prediction. For research, run from a clean commit, record its hash, UTC date, arguments and limitations in a dated report under `research/`. Keep reports anonymous.

## Record a shared launch

Run `node tests/harness/launch/film.ts .scratch/launch.mp4` with an existing output directory, Chrome and FFmpeg with libx264. Choose a new filename for each run. The harness renders a silent 34-second MP4 at 30 frames per second. It uses the game's room authority, stock parts and Canvas renderer. Three synthetic pilots opt in, launch together and stage at fuel exhaustion. The opening countdown holds the initial state. The first six seconds of ascent run at real time, then three tracking cameras show the same ticks at 4×. The crossing times on screen mark the first displayed frame above Terra's atmosphere. The script fails if a rocket is lost or misses space. This is a suborbital ascent test and does not exercise network timing.

For a real outbound application message from an eight-ship room, run `node tests/harness/launch/room.ts --packet`. At tick 12 the roster contains all pilots. Only nearby tracks need a fresh update on this tick. Room rate is a time multiplier, while each track's rate is angular velocity. Track positions are in metres relative to the body's centre and velocities are in metres per second. An owner checkpoint or a change in vehicle geometry produces a larger message.

# Verified flights

The flight engine is deterministic. Given the same starting state and the same inputs, it should produce the same flight. The server can use that to check a [player-reported](offline-play.md#flight-data) flight without trusting the client.

## How it works

1. The client uploads the starting state, its inputs per tick and the engine version that flew the flight.
2. The client also uploads what it claims happened: the event log with tick numbers, and a hash of the vessel state at regular checkpoints.
3. The server re-runs the inputs on the same engine version.
4. If the same events happen on the same ticks and every checkpoint hash matches, the flight is marked `verified`.

Events include staging, part loss, structural failure, sphere-of-influence changes, docking, landing and crashes. A mismatch points to the first tick where the two runs diverged, which is useful for debugging too.

## Cost

Coasting on rails is computed in closed form, so re-running a months-long coast is cheap. The cost sits in the short powered and atmospheric segments. Verification can run in the background on spare capacity and need not finish before the player sees the result.

## What exact matching needs

Matching to the tick requires bit-identical results on the client and the server.

- **Same engine version.** The physics changes often. Keep old engine builds available to the verifier, or accept that flights from retired versions stay player-reported.
- **Same floating-point math.** Basic arithmetic is identical everywhere, but `Math.sin`, `cos`, `exp`, `pow` and `atan2` may differ slightly between browser engines. Routing them through one deterministic implementation removes that difference. A Rust core compiled to WebAssembly for the browser and to native code for the server would get the same result.
- **No hidden inputs.** No wall-clock time, frame-rate-dependent steps or unseeded randomness in the simulation. [Architecture](../../ARCHITECTURE.md) already requires this.

Until the math is unified, comparing events with a small tolerance on timing and state would still catch edited saves. Bit-exact matching would remove the guesswork.

## Keep the door open

- Keep inputs as the only way a pilot affects a flight, so a recording of inputs is complete.
- Keep the replay and structure [harnesses](../../tests/harness/structure.md) able to record and compare event logs. They are the start of the verifier.

# Future ideas

These are far-reaching goals: where Apogee could go at its best, well beyond the current roadmap. They are ideas, not commitments or schedules. Nothing here should shape today's code beyond the "keep the door open" notes in each file. The [roadmap](../../ROADMAP.md) decides what gets built.

**Revisit an idea before implementing any of it.** These notes capture one moment's thinking. The game, the architecture and the tools available will have changed by the time one is picked up. Check each idea against the current code and plans, and decide again what still holds.

| Idea                                    | Summary                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [Repairs in flight](repairs.md)         | When would diagnosing a fault or having an engineer aboard change a mission?                                                    |
| [Steam release](steam.md)               | Ship the browser game as a desktop app on Steam, with optional co-op hosting from the player's machine.                         |
| [Offline play](offline-play.md)         | Fly offline in local systems on any platform. Uploaded flights stay marked as player-reported.                                  |
| [Verified flights](verified-flights.md) | Re-run an uploaded flight on the server and accept it only if the same events happen at the same ticks.                         |
| [Rust simulation core](rust-core.md)    | A performance rewrite once slowdowns appear: one Rust core compiled to WebAssembly for browsers and to native code for servers. |

When an idea is scheduled, move its decisions into the relevant guide or plan and delete the file here.

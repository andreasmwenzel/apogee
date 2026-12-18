# Rust simulation core

A possible performance rewrite for when multiplayer grows and the TypeScript engine starts to slow down. Measure first. Rewrite only when one of the triggers below shows up.

## Port the core, not the server

The Node server is glue for sign-in, cookies, the fleet relay and clock checkpoints. Rust would not improve any of it, and Convex keeps persistence and permissions either way.

The candidate is the deterministic simulation in `src/flight`, `src/vehicle` and `src/world`. The authoritative server and the browser's prediction both run it, so they must stay identical. A Rust server alongside a TypeScript client would mean writing every physics change twice. The two copies would also drift apart, because Rust's math library doesn't match V8 bit for bit.

Instead, compile one Rust core twice:

- **WebAssembly in the browser.** It runs prediction and offline play, ideally in a Web Worker so physics leaves the UI thread. Phones benefit most.
- **Native code on the server.** It runs the authoritative simulation for each active solar system, and could also run in a Steam host's app (see [Steam release](steam.md)).

With one deterministic math library on both sides, results match exactly. That also makes [verified flights](verified-flights.md) bit-exact. An entity-component design, where parts are entities and physics systems run over components, fits the vehicle compiler and the per-system debug switches.

## When it is worth it

Current measurements don't justify it. Eight rockets took about 0.02 ms per tick in Node, against a 16.7 ms budget at 60 Hz. Rewrite when the multiplayer experiments show one of these:

- **Uneven tick timing** from Node's garbage collector, felt as stutter while docking or flying in formation.
- **Hosting cost.** Memory or CPU per active solar system limits how many fit on one inexpensive machine. A Node process takes tens of MB, where Rust needs a few.
- **A populated system exceeds the budget.** Many satellites, stations and debris, or several active craft under physical warp.
- **Browser physics competes with rendering** on lower-end devices.

Try the algorithmic savings first, because each is likely to buy more than the language change. Coasting craft follow their orbits on rails. Each pilot receives updates for other craft at a rate set by relevance: full rate for craft near any of the pilot's own ships, such as during formation flying or docking, or in view, and sparse updates for distant ones. Warp steps where it needs to. Rust helps raw speed, steady timing and memory. It does not help bandwidth or latency.

## Keep the door open

- Keep the simulation pure: no DOM, no wall clock, seeded randomness. [Architecture](../../ARCHITECTURE.md) already requires this.
- Route `Math.sin`, `cos`, `exp`, `pow` and `atan2` through one module so the implementation can be swapped on both sides.
- Keep the physics server a separate process with a narrow interface: commands in, snapshots and events out.
- Define network messages in a schema that doesn't depend on TypeScript.
- Keep replay and structure [harness](../../tests/harness/structure.md) recordings in a form any language can read, so they can serve as the reference a port must match.

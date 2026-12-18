# Hosted solar systems

The first milestone is a single invited pilot who can build on a laptop, leave a ship in orbit and resume it on a second device after a server restart. Research, designs, drafts and fleet history should follow the player. The [picker](convex.md#try-the-hosted-app-locally) opens the selected system with its saved clock and mode. The browser keeps a local checkpoint and uploads the Solo fleet and workshop to Convex File Storage.

## Phase 1

Use the issues below for acceptance checks and current status. Start the local workshop and import preview independently of sign-in. Use synthetic players in tests and free tiers with paid overages disabled.

| Task                                                                                            | Depends on                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Resume in the VAB or on the pad](https://github.com/andreasmwenzel/apogee/issues/13)           | None                                                                                                                                                                            |
| [Sign in and return to the same account](https://github.com/andreasmwenzel/apogee/issues/14)    | None                                                                                                                                                                            |
| [Admit a friend to the private game](https://github.com/andreasmwenzel/apogee/issues/15)        | [#14](https://github.com/andreasmwenzel/apogee/issues/14)                                                                                                                       |
| [Create and switch private solar systems](https://github.com/andreasmwenzel/apogee/issues/16)   | [#14](https://github.com/andreasmwenzel/apogee/issues/14)                                                                                                                       |
| [Continue building on another device](https://github.com/andreasmwenzel/apogee/issues/17)       | [#13](https://github.com/andreasmwenzel/apogee/issues/13), [#16](https://github.com/andreasmwenzel/apogee/issues/16)                                                            |
| [Reuse personal blueprints across systems](https://github.com/andreasmwenzel/apogee/issues/18)  | [#16](https://github.com/andreasmwenzel/apogee/issues/16)                                                                                                                       |
| [Resume a flight after a restart](https://github.com/andreasmwenzel/apogee/issues/19)           | [#17](https://github.com/andreasmwenzel/apogee/issues/17)                                                                                                                       |
| [Preview existing browser saves](https://github.com/andreasmwenzel/apogee/issues/20)            | None                                                                                                                                                                            |
| [Copy local progress into a hosted account](https://github.com/andreasmwenzel/apogee/issues/21) | [#18](https://github.com/andreasmwenzel/apogee/issues/18), [#19](https://github.com/andreasmwenzel/apogee/issues/19), [#20](https://github.com/andreasmwenzel/apogee/issues/20) |
| [Prove the whole trip survives recovery](https://github.com/andreasmwenzel/apogee/issues/22)    | [#15](https://github.com/andreasmwenzel/apogee/issues/15), [#21](https://github.com/andreasmwenzel/apogee/issues/21)                                                            |
| [Monitor hosted play with Sentry](https://github.com/andreasmwenzel/apogee/issues/23)           | [#19](https://github.com/andreasmwenzel/apogee/issues/19)                                                                                                                       |

## How the pieces fit

Use [Svelte 5 for the game controls and SvelteKit for the hosted SPA](../ARCHITECTURE.md#frontend-decision). Keep the deterministic TypeScript simulation separate from UI updates. The [flight session](../src/flight/session.ts) can run in Node or in an offline browser.

- WorkOS verifies the identity. Convex handles admission, player records, system metadata, catalog entries and confirmed save references.
- The Solo browser advances the clock and checkpoints the fleet. Host rooms use one server clock and sequenced commands. See [system snapshots](../ARCHITECTURE.md#system-snapshots).
- Large saves belong in private storage. Write and verify each candidate before publishing a new revision in Convex. A stale writer must never overwrite another device's work. Back up the referenced objects and database together.

The [cooperative launch experiment](../ROADMAP.md#next--fly-a-cooperative-launch) can run independently with disposable ships before Phase 1. It grants no access to hosted saves.

## After Phase 1

Friends can join the host's solar system and fly different ships. The host controls warp. A pilot keeps grants on individual control units when ships dock. Docking can succeed even if the pilot cannot control the combined ship. Unless the host locks the port, the pilot can undock their own ship and fly it again.

A future flight atlas could show anonymous trajectories grouped by simulated date. Public attribution and read-only replays are separate choices.

See the [glossary](../GLOSSARY.md) for the model and the [architecture guide](../ARCHITECTURE.md) for clocks and save compatibility.

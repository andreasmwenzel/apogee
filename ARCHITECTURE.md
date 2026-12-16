# Apogee architecture

## Frontend decision

Use Svelte 5 for the pilot interface and game controls. There are two browser entry points so the game can also run from a single file with no network or login.

- The [static SvelteKit app](web/src/routes) owns sign-in, the account and solar system selection. [Node](server/hosted.ts) serves the SPA at `/`, `/account` and `/systems` and handles WorkOS callbacks, cookies and token refresh. The [session component](web/src/lib/Session.svelte) connects directly to Convex. Subscribe to the data a page needs, key collections by ID and keep edits local until a mutation succeeds. See the [live update checks](docs/convex.md#keep-svelte-updates-small).
- **Play Apogee** loads the game document at `/play`. Vite also builds this game for local use and the offline HTML edition. The [HUD](src/ui/Hud.svelte) chooses assembly, pad, map or flight. [Dialogs](src/app/markup.ts) use the same mount lifecycle. Use components for markup and interaction state, and send pilot actions through the existing controllers.
- The [display adapter](src/ui/surface.svelte.ts) publishes snapshots at the HUD cadence. A mounted control survives a new frame. Copy mutable values that the UI reads when adding new simulation fields. Keep immutable body and design references stable. The renderers draw from the simulation on their own schedule. The physics loop never depends on Svelte or a database subscription.

[The private server](server/start.ts) requires a configured identity provider. [Vite](vite.config.ts) serves the game directly for development and local previews. Both use the [fleet relay](server/fleet.ts) for visible orbits and room scores. The hosted server passes a session check and disconnects sockets on sign-out. Vite explicitly enables local play. Hosted solar systems start outside the public relay.

On **Play**, [Convex](convex/systems.ts) checks ownership and selection and grants one active session per pilot. The [game server](server/clock.ts) measures foreground time between check-ins in the workshop and on the pad. During flight the browser supplies elapsed simulation time including warp. A checkpoint carries a session identifier and sequence so a delayed write cannot undo a later one. Reopening starts from the last confirmed checkpoint with no offline catch-up. The map preview stays local.

[Local save keys](src/app/storage.ts) include the confirmed system ID during hosted play. The standalone game and **Open local saves** retain their original keys. Authoritative flight physics and cross-device ship storage are [planned separately](docs/solar-systems.md).

## Where a new feature belongs

The simulation owns what happens, including calculations that determine the next tick. Svelte decides when a view needs a fresh answer. A flight must produce the same events and checkpoint with the map closed or with no UI at all.

| What does the code do?                               | Where does it go?                                                                                                                  | How do we check it?                                                                  |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Define a part or compile a design into stages        | [Vehicle parts](src/vehicle/parts.ts) and [assembly](src/vehicle/assembly.ts)                                                      | [Vehicle tests](tests/framework.test.ts)                                             |
| Decide whether an action is legal or change a flight | [Commands](src/flight/commands.ts) and [session ticks](src/flight/session.ts)                                                      | [Headless flight](tests/headless.test.ts) and [replay](tests/maneuvers.test.ts)      |
| Compute a value for several callers                  | A plain function in the domain that owns the inputs, such as [maneuvers](src/flight/maneuvers.ts) or [traffic](src/map/sandbox.ts) | [Orbit and selection tests](tests/sandbox.test.ts)                                   |
| Award science, store a ship or write a save          | [Flight observers](src/app/flight-events.ts), [registry](src/fleet/registry.ts) or [profile](src/app/profile.ts)                   | [Career](tests/career.ts) and [fleet](tests/world.ts)                                |
| Publish a sample or keep a field in focus            | [Frame loop](src/app/frame.ts), [display adapter](src/ui/surface.svelte.ts) and the mounted control                                | [HUD tests](tests/hud.svelte.spec.ts) and [control tests](tests/game.svelte.spec.ts) |
| Project an orbit or manage graphics resources        | [Map camera](src/map/camera.ts) and [renderer](src/render/scene.ts)                                                                | [Map rotation](tests/map-rotation.ts) on WebGL and Canvas                            |

For example, a future flexible joint would store its stiffness in the design. The vehicle compiler would resolve its endpoints. The solver would advance displacement and decide when the joint breaks. A structural inspector could rank the sampled loads only while open. Closing the inspector must have no effect on breakage.

### Choosing inputs for a view

Start with a local `$derived`. In the [workshop](src/ui/assembly/Assembly.svelte), edits replace the design. Switching categories keeps the same design and launch body, so the component can reuse its performance result. Changing the site recalculates performance while preserving the part tree.

The [map menu](src/ui/map/Chart.svelte) reads catalogue names and IDs. [Navigation](src/app/navigation.ts) needs the parent body. Only the inspector asks for the selected position at map time in seconds. A remote pilot can move while local time stands still. Resample the selection on publication and let the camera read all positions at its own cadence. A new session replaces the catalogue even if the time and selected ID match.

Before sharing a result, [measure the callers](docs/hud-benchmark.md). Check that they need the same inputs at the same instant. Document who publishes the sample, its units and which edits replace it. Keep any cache with its owner and discard it when that owner goes away. Leave caches, proxies and graphics handles out of checkpoints.

### Editing a burn while paused

1. [The input](src/ui/maneuver/ComponentInput.svelte) keeps unfinished text and focus. It passes valid changes to [editNode](src/app/navigation.ts), which dispatches the command against the current session.
2. [The maneuver code](src/flight/maneuvers.ts) edits the last leg. Each call to `sequence` predicts each leg using its predecessor's result. An earlier leg can change the rest of the plan at the same tick. The [replay test](tests/maneuvers.test.ts) changes that leg directly in a fixture.
3. [The editor](src/ui/maneuver/Maneuver.svelte) and [map drawing](src/map/draw.ts) read predictions on their own schedules. The execute command checks the live plan and fuel again. The session advances to the burn time, spends fuel and emits the event. Svelte effects never commit a burn or a reward.

## One flight session

Try `rg -n stageLock src tests` to trace a button from [app routing](src/app.ts) to [command dispatch](src/flight/commands.ts). Keep rewards in [flight observers](src/app/flight-events.ts) so [rehearsals](src/vehicle/rehearsal.ts) can run the same physics without advancing a career.

Boarding another ship replaces the [session](src/flight/session.ts). Controllers that outlive it must read the current flight at action time. For a headless example, see the [checkpoint replay test](tests/framework.test.ts).

## Saves

- [Profile](src/app/profile.ts) owns the workshop and career. Boarding a ship must leave the player's draft intact. Use `emptyDesign()` for new vehicles. `design()` without arguments builds a legacy reference craft.
- Each Career or Sandbox workshop remembers its own assistance and last chosen location (`build` or `pad`). The map and cockpit are transient. Only infer the location from vehicle completeness when a save lacks a recognized location. Returning to the pad never starts a countdown.
- [Registry](src/fleet/registry.ts) owns each ship and its history. Boarding keeps its ID. Resuming a recorded event creates a new ship. [Remote traffic](src/fleet/client.ts) is display-only. Room codes provide no authentication.
- [Validate checkpoints](src/flight/checkpoint.ts) before [restoring](src/flight/session-state.ts). A missing equipment field can mean the ship predates that feature. For example, early ships had a built-in canopy. After impact, `config` still describes the original blueprint, `hull` the surviving parts and `stages` the usable propulsion.

## Assembly

[Assembly](src/vehicle/assembly.ts) stores parts from nose to tail. Compiled stages run in ignition order. An inline separator belongs to the node above the joint and falls away with the stage below.

## Time and coordinates

System time is `epoch + flight.t` in seconds. Switching ships can change the epoch of a suspended burn while preserving its mission time. Body phases already include the epoch. Pass mission time to the [ephemeris](src/world/ephemeris.ts). In a [burn sequence](src/flight/maneuvers.ts), only the first burn has an absolute mission time. Later burns store delays.

Flight uses SI units and radians. The launch site starts on +Y, north points along −Z and orbital angles increase clockwise. Use inertial velocity for orbits, [air-relative velocity](src/flight/rotation.ts) for drag and ground-relative velocity for touchdown.

## Orbital sandbox

[Map traffic](src/map/sandbox.ts) uses parent radii measured from the center, angles in degrees and phase in fractions of a period. A periapsis of 1.25 puts the low point 0.25 radii above the surface. [Sandbox tests](tests/sandbox.test.ts) show a custom orbit.

## Model limits

[Drag](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/) and [fin stability](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-aerodynamics/) are tuned for play. [Entry heating](src/flight/loads.ts) uses the [Sutton–Graves approximation](https://ntrs.nasa.gov/api/citations/20220018610/downloads/AIAA_Aviation_2022_Paper-6.pdf?attachment=true#page=2) with one thermal mass. Full-size Terra approximates [Earth](https://science.nasa.gov/earth/facts/). Skipping ahead to a departure window bypasses thermal cycles. The [eclipse forecast](src/world/forecast.ts) can miss grazing events.

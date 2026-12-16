# Apogee architecture

## One flight session

Try `rg -n stageLock src tests` to trace a button from [app routing](src/app.ts) to [command dispatch](src/flight/commands.ts). Keep rewards in [flight observers](src/app/flight-events.ts) so [rehearsals](src/vehicle/rehearsal.ts) can run the same physics without advancing a career.

Boarding another ship replaces the [session](src/flight/session.ts). Controllers that outlive it must read the current flight at action time. For a headless example, see the [checkpoint replay test](tests/framework.test.ts).

## Saves

- [Profile](src/app/profile.ts) owns the workshop and career. Boarding a ship must leave the player's draft intact. Use `emptyDesign()` for new vehicles. `design()` without arguments builds a legacy reference craft.
- [Registry](src/fleet/registry.ts) owns each ship and its history. Boarding keeps its ID. Resuming a recorded event creates a new ship. [Remote traffic](src/fleet/client.ts) is display-only. Room codes provide no authentication.
- [Validate checkpoints](src/flight/checkpoint.ts) before [restoring](src/flight/session-state.ts). A missing equipment field can mean the ship predates that feature. For example, early ships had a built-in canopy. After impact, `config` still describes the original blueprint, `hull` the surviving parts and `stages` the usable propulsion.

## Assembly

[Assembly](src/vehicle/assembly.ts) stores parts from nose to tail. Compiled stages run in ignition order. An inline separator belongs to the node above the joint and falls away with the stage below.

## Time and coordinates

World time is `epoch + flight.t` in seconds. Switching ships can change the epoch of a suspended burn while preserving its mission time. Body phases already include the epoch. Pass mission time to the [ephemeris](src/world/ephemeris.ts). In a [burn sequence](src/flight/maneuvers.ts), only the first burn has an absolute mission time. Later burns store delays.

Flight uses SI units and radians. The launch site starts on +Y, north points along −Z and orbital angles increase clockwise. Use inertial velocity for orbits, [air-relative velocity](src/flight/rotation.ts) for drag and ground-relative velocity for touchdown.

## Orbital sandbox

[Map traffic](src/map/sandbox.ts) uses parent radii measured from the center, angles in degrees and phase in fractions of a period. A periapsis of 1.25 puts the low point 0.25 radii above the surface. [Sandbox tests](tests/sandbox.test.ts) show a custom orbit.

## Model limits

[Drag](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/) and [fin stability](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-aerodynamics/) are tuned for play. [Entry heating](src/flight/loads.ts) uses the [Sutton–Graves approximation](https://ntrs.nasa.gov/api/citations/20220018610/downloads/AIAA_Aviation_2022_Paper-6.pdf?attachment=true#page=2) with one thermal mass. Full-size Terra approximates [Earth](https://science.nasa.gov/earth/facts/). Skipping ahead to a departure window bypasses thermal cycles. The [eclipse forecast](src/world/forecast.ts) can miss grazing events.

## Persistent worlds

The [Worlds client](src/worlds/client.tsx) sends inputs through a separate same-origin WebSocket at `/worlds`. In this mode the [frame loop](src/app/frame.ts) draws server snapshots without advancing a second simulation or publishing to the independent relay. The host controls world time. The [server](server/worlds.ts) binds the connection to the hash of a browser-generated pilot key. A callsign is a label. Invite secrets live in memory and enter through the URL fragment. [World commands](server/world.ts) check membership, ownership and the current assignment before acting.

The [timeline](server/timeline.ts) advances all live sessions on one 60 Hz clock. World time is Unix seconds. The launch epoch plus mission time gives the same world time for every live ship. The independent real launch timestamp is for sorting and inspection. The host sets a ceiling. A spacecraft near a burn or encounter can limit the step for everyone. Free fall can advance analytically between events. Long skips approximate heating and attitude. Walking uses real-time steps.

The [SQLite archive](server/archive.ts) commits the clock and dirty ships together and validates serialized checkpoints before commit. Snapshots retain 12 manual, six periodic and three pre-hosting recovery points. A branch copies the fleet with new IDs and a link to each original flight. [Atlas playback](src/atlas/model.ts) uses the shared calendar, omitting the repeated path before the fork when the parent flight is visible. The atlas serves pages of trajectories with bounded sampling. A client currently loads all accessible pages before playback.

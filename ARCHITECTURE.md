# Apogee architecture

## Frontend decision

Use Svelte 5 for the pilot interface and game controls. There are two browser entry points so the game can also run from a single file with no network or login.

- The [static SvelteKit app](web/src/routes) owns sign-in, the account and solar system selection. [Node](server/hosted.ts) serves the SPA at `/` and `/systems` and handles WorkOS callbacks, cookies and token refresh. The [session component](web/src/lib/Session.svelte) connects directly to Convex. Subscribe to the data a page needs, key collections by ID and keep edits local until a mutation succeeds. See the [live update checks](docs/convex.md#keep-svelte-updates-small).
- **Play** loads the game document at `/play`. Vite also builds this game for local use and the offline HTML edition. The [HUD](src/ui/Hud.svelte) chooses assembly, pad, map or flight. [Dialogs](src/app/markup.ts) use the same mount lifecycle. Use components for markup and interaction state, and send pilot actions through the existing controllers.
- The [display adapter](src/ui/surface.svelte.ts) publishes snapshots at the HUD cadence. A mounted control survives a new frame. Copy mutable values that the UI reads when adding new simulation fields. Keep immutable body and design references stable. The renderers draw from the simulation on their own schedule. The physics loop never depends on Svelte or a database subscription.

[The private server](server/start.ts) requires a configured identity provider. [Vite](vite.config.ts) serves the game directly for development and local previews. Both use the [fleet relay](server/fleet.ts) for visible orbits and room scores. The hosted server passes a session check and disconnects sockets on sign-out. Vite explicitly enables local play. Hosted solar systems start outside the public relay.

On **Play**, [Convex](convex/systems.ts) checks ownership and selection and grants one active session per pilot. The [game server](server/clock.ts) measures foreground time between check-ins in the workshop and on the pad. During flight the browser supplies elapsed simulation time including warp. A checkpoint carries a session identifier and sequence so a delayed write cannot undo a later one. Reopening starts from the last confirmed checkpoint with no offline catch-up. Before launch the browser also reports warped time from the pad and the map.

[Failure reports](docs/failure-reports.md) exist only in hosted play. The server passes their configuration to signed-in pages. One [shared module](src/hosted/report.ts) decides what a report may contain and how many leave each day. Report a failure where the app handles it. Never call the reporter from the simulation.

[Local save keys](src/app/storage.ts) include the confirmed system ID during hosted play. The standalone game and **Open local saves** retain their original keys. Authoritative flight physics and cross-device ship storage are [planned separately](docs/solar-systems.md).

## Cooperative flight design

The Multiplayer dialog offers orbit sharing through the fleet relay and temporary shared flights through [FlightRoom](src/cooperative/room.ts). Shared simulation runs on the development and preview servers. The hosted account server rejects shared flight upgrades. A random invite link admits up to eight pilots with server access. Each connection owns one disposable Sandbox session. The first pilot hosts and the oldest remaining pilot takes over on disconnect. Disconnect removes that pilot's vehicle. Empty rooms disappear. The host starts with a copy of the active local Career or Sandbox draft and guests use their own Sandbox drafts, but shared flights never save to a solo fleet or award Career progress.

The room ticks at 60 Hz without a network dependency. [Replication](src/cooperative/replication.ts) prepares per-pilot updates after each step. The [transport](server/cooperative.ts) handles socket admission, buffering and heartbeat. Launch records the current room time as the mission epoch. Each of the eight pilot slots has a launchpad on Terra, 100 m apart along the equator. The server and both renderers use the same [pad positions](src/cooperative/pads.ts). Readiness shares a validated design snapshot with the room. The host can ignite two or more ready vehicles at one epoch. Returning to Assembly withdraws readiness. An independent launch still starts immediately. The host can repeat fixed steps at 1–4× or request guarded 10×, 20× or 50×. The server checks orbital boundaries, thrust, atmospheric clearance and proximity before each accelerated tick above 4×. A pilot can request a one-time return to 1× at a maneuver. The stop request alone never fires a burn. Pilots can fly manually or arm the Sandbox flight computer. Armed burns run on the room clock, including every leg of a plan. Only the host can accelerate time.

The [browser](src/cooperative/client.ts) passes room ticks, inputs and checkpoints to [Prediction](src/cooperative/prediction.ts). It discards acknowledged commands and replays the remaining inputs at their original ticks. Each launch gets a new vessel number within the room. Pilot numbers can be reused, so motion history and visual effects follow vessel identity. The HUD and server share [command permissions](src/cooperative/protocol.ts). The flight session checks the payload and the current physical conditions. The server sends owner checkpoints on input, rate and vehicle changes and once a second. Other ships use short motion estimates from 10 Hz tracks, dropping to 5 Hz for distant ships at real time and increasing to 30 Hz above 4×. Roster and vehicle changes refresh geometry. The browser uses these estimates for the cockpit and map only. Reconnect recovery is pending. Through 50× the room still integrates every 60 Hz physics tick. Two consecutive simulation frames above 16.7 ms at 20× or 50× reduce that room to 10×. Before each tick the [encounter guard](src/cooperative/encounter.ts) looks five simulated seconds ahead. It rejects distant pairs by closest approach, then sweeps the same collision capsules used in flight against other pilots, mounted station modules and loose debris. Close formations and safe passes can accelerate. The forecast holds velocities and attitudes fixed, so acceleration or rotation can shorten the warning. The contact solver still decides actual impacts.

The [contact solver](src/flight/contact.ts) runs on the shared server after each 60 Hz tick, including each physical warp substep. It compares free-flying craft with the same primary ID, skipping frame transitions, landed craft and station docking. Each retained core uses a rounded cylinder matching the rendered hull scale. Its orientation is fixed over the tick. Sweep the relative displacement to the earliest hit, apply equal and opposite normal impulses using live mass, and correct the remaining travel. Resolve up to two impacts per ship on average per tick in deterministic pilot order for ties. The provisional restitution of 0.2 retains one fifth of normal closing speed on rebound. Tangential velocity is unchanged. The room includes pitch and yaw in contact speed and effective mass. The sweep uses the widest fitted core row over the whole stack. This can register contact early at a narrow nose and misses protruding hardware. Port capture remains separate.

Contact returns the room to 1× and immediately publishes checkpoints and affected pilot IDs. Repeated touches less than half a simulated second apart keep solving at 60 Hz and batch corrections at the normal packet rate. Each socket retains contact IDs until its next successful send. Observers drop pre-impact velocity history. The browser never resolves a collision from an estimated position. The launch lab runs the same contact pass. Solo flight has no room.

Shared launches open in Group view. Flights that start in orbit follow the local pilot. Group and individual views remember their own zoom. The camera can follow another pilot while instruments and commands stay with the local flight. Both poses use the same predicted tick so high orbital speed does not turn a fractional tick into tens of metres of apparent separation. WebGL draws full vehicles within 1 km, simplified shapes out to 2 km and lights out to 90 km with a horizon check. Group framing fits pilots within 1 km, gradually dropping their influence by 2 km. Wheel zoom adjusts the framing. Tags show distance from the camera subject. Power, legs and opening canopies travel with the motion samples. Remote clients integrate released stages from authoritative samples. The renderer derives the [atmospheric wake](src/render/trails.ts) locally. Each wake samples distance travelled, leaves clear air beyond the engine flame and retains up to 256 points for 24 simulated seconds in rotating coordinates. Spread, drift and lighting are visual effects with no forces, networking or saved state.

### Durable hosted target

Production admission and recovery still depend on the [hosted plan](docs/solar-systems.md).

One dedicated process owns each active system's clock and authoritative flight outcomes. Convex coordinates access and durable records. Pilots send sequenced inputs. The server verifies control, advances the same deterministic TypeScript engine used offline and acknowledges applied inputs by tick. The controlling browser predicts its own flight immediately, reconciles to authoritative checkpoints and replays outstanding inputs. Restore a fresh checkpoint after reconnecting.

For other ships, interpolate timestamped position and attitude. Extrapolate briefly on late samples and mark stale tracks. Discard obsolete predictions on staging, damage, frame changes or contact. Send engineering state on events or inspection. Spend bandwidth where screen error, closing speed or predicted closest approach warrants it. Test metre-scale error for distant launches and tighten tolerances for formation and docking. Only the authority decides contact, damage, resource use and history.

The host chooses a rate for this system alone. Repeat fixed physics ticks at 1–4× while deadlines permit. Before a rails step, take the earliest safe boundary across all ships. Give sphere-of-influence transitions priority at ties, resolve the frame with ordinary physics and recompute every bound. Interrupt high warp for any airborne ship in atmosphere or under thrust, imminent impact, close encounter or maneuver node with pause enabled. Show the blocking ship and event. Return to 1× before applying a burn. A node stops acceleration without executing the maneuver. Parked ships follow their surfaces. Map mission time through its system epoch to the shared universe calendar for Atlas queries.

Keep experiments reproducible through the same named options in development controls and scripts. Reset to production defaults. Physics options belong to the whole experiment, never to an individual guest. Compare cost and observable errors against full physics before skipping work. Record tick deadlines, bytes, acknowledgment delay, prediction corrections and stale time separately from rendering.

## Where a new feature belongs

The simulation owns what happens, including calculations that determine the next tick. Svelte decides when a view needs a fresh answer. A flight must produce the same events and checkpoint with the map closed or with no UI at all.

| What does the code do?                               | Where does it go?                                                                                                                  | How do we check it?                                                                  |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Define a part or compile a design into stages        | [Part catalogue](src/vehicle/catalog/README.md) and [assembly](src/vehicle/assembly.ts)                                            | [Vehicle tests](tests/framework.test.ts)                                             |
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

Follow the [pre-launch policy](AGENTS.md). Test current-build round trips. Historical formats are outside routine development scope.

- [Profile](src/app/profile.ts) owns the workshop and career. Boarding a ship must leave the player's draft intact. Use `emptyDesign()` for new vehicles. `design()` without arguments builds a legacy reference craft.
- Each Career or Sandbox workshop remembers its own design and last chosen location (`build` or `pad`). The map and cockpit are transient. Only infer the location from vehicle completeness when a save lacks a recognized location. Returning to the pad never starts a countdown.
- [Registry](src/fleet/registry.ts) owns each ship and its history. Boarding keeps its ID. Resuming a recorded event creates a new ship. [Remote traffic](src/fleet/client.ts) is display-only. Room codes provide no authentication.
- [Validate checkpoints](src/flight/checkpoint.ts) before [restoring](src/flight/session-state.ts). A missing equipment field can mean the ship predates that feature. For example, early ships had a built-in canopy. After impact, `config` still describes the original blueprint, `hull` the surviving parts and `stages` the usable propulsion.

## Assembly

[Assembly](src/vehicle/assembly.ts) stores parts from nose to tail. Compiled stages run in ignition order. An inline separator belongs to the node above the joint and falls away with the stage below.

## Compiled flight geometry

[Resolved geometry](src/vehicle/resolved.ts) caches the axial layout for a live hull and retained stage count. Treat that input as immutable. Replace the hull on damage and rebind after separation. Fuel, bend, charge and heat stay on the flight. Never cache those values on a design.

[Mass properties](src/flight/mass.ts) sum dry moments and unit contributions about the nose, then shift inertia to the current center of mass. A uniformly draining stage uses one coefficient group. Routed tanks contribute separately by port ID, including pump mass. RCS propellant follows its own block. Structure shares the layout, expands individual surface copies and records their mounting directions. The compiled data is disposable and stays out of checkpoints.

## Live structures

One flight advances one rigid body. A fin can heat up, bend and break independently. The workshop keeps the original design. A damaged flight gets a separate hull. The session can run without a renderer.

| When adding a feature              | Where it belongs                                                                                                                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Define hardware and mounting rules | `src/vehicle/catalog.ts`, `parts.ts` and `assembly.ts`. Keep symmetric mounts compact in the blueprint.                                                                                                         |
| Compute fixed geometry             | `compileStructure` in `src/flight/structure.ts` expands the live mounts and precomputes the fin axes. `assembly.compile` builds the propulsion stages.                                                          |
| Change the next tick               | Keep history on `Flight` in `sim.ts`. For example, `advanceFin` uses the previous bend to calculate exposure. A new fatigue variable belongs in `FinState`, the solver, checkpoint validation and replay tests. |
| Change which parts survive         | Replace the hull or change the retained stage count, then call `bindStructure`. See `impact.ts`, `propulsion.ts`, `structure.ts` and the training handoff.                                                      |
| Save or replay                     | `session-state.ts` restores history. `checkpoint.ts` validates it. `session.ts` emits each new loss once. Rehearsals copy mutable state.                                                                        |
| Show a result                      | Read the live hull in `rocket.ts` and `canvas-vehicle.ts`. Derive a hottest-fin label from the sample in the view. Closing the view must leave the flight unchanged.                                            |

The launch node, mount and copy allocate a local ID such as `2-0-1`. The fin root uses its fin's ID. Before filtering mounts, `liveNodes` writes those IDs onto the copies. A surviving copy keeps its original azimuth and ID even when it becomes the first entry. Axial nodes retain their launch order because current damage removes a suffix. A legacy damaged hull recovers whole mounts in blueprint order. Old fins start at hull temperature with zero damage and bend.

A local ID belongs to one flight. Use the registry ship ID with it when comparing ships. Boarding and replay preserve the saved local IDs. A new launch gets independent history. A future merge must carry each source ship ID through the merge and split. Interior axial removals would also need stored axial IDs.

### Substep order and limits

Sample air motion, body rates and mass properties before applying impulses. [Aerodynamic loads](src/flight/aerodynamics.ts) project local flow onto each exposed fin face, reduce lift area by the cosine of root bend and sum forces and moments about the current center of mass. All retained stages are exposed. The radial direction decides which root faces the wind. The transverse face normal determines lift and roll damping. Body lift and drag remain aggregate. No aerodynamic pass runs in vacuum. Root bending and damage use the magnitude of the same face load in addition to a baseline axial load. Heating uses the windward exposure. When the previous dynamic pressure is at least 25 kPa and a damaged root could still overload at its current strength, split the next physics step into intervals of at most 1/240 second for failure timing. The threshold follows from minimum strength divided by maximum exposure. Update exterior loads, then use dynamic pressure in Pa, heat flux in W/m² and skin temperature in K to advance each root. Bend is in radians. The hull and fins share an absorbed radiation sample. Each root integrates its heat flow against the same skin temperature. Apply the equal and opposite contact energy once to the hull before committing failure. The strength curve and hinge constants are gameplay approximations.

Collect all failures before changing the hull. Process them in assembly order. Each detached fin keeps the velocity at its location. Shift the surviving center and velocity, subtract dry mass and lift, then rebind surviving state once before checking ground contact. Loss records describe the split. Detached fins have no further contact simulation. Session events follow the substep.

The cache uses hull identity and retained stage count. Replace a hull when geometry changes. Fuel burn, heat and camera changes reuse the model. A full rebuild keeps the rare failure path simple. Measure it again before adding selective invalidation. Future thermal contacts, power feeds and fuel lines each need explicit connections. The current hinge approximates local deflection only.

### Reproduce the experiment

Run `npm run dev` and open `/tests/structure.html?case=load&frame=42`. Step past tick 61. Try `mirror`, `backup` and `coast` in the same page. Append `&canvas` to exercise the fallback. Each step advances 1/60 s. The fixture starts at 16.5 km with a vertical speed of −180 m/s. Loaded cases start at 1,600 m/s horizontally with a −0.55 rad offset (+0.55 for the mirrored case). The aligned control uses 900 m/s.

The fixture in `tests/harness/rig.ts` powers a 480 W pump from 10 kJ through one or both fin roots. A lost connection affects the following tick. This circuit drives the real throttle and consumes stage fuel only in the lab. The lab never writes pilot saves. Normal flight uses the same fin solver.

- `node --test tests/structure.test.ts` checks mirrored loads, independent variables, simultaneous loss, conservation, training, impact, legacy saves and replay.
- `node scripts/flight-baseline.ts` runs three 600-tick flights. Compare with the same script on the original engine.
- `node --expose-gc scripts/benchmark-structure.ts` times 10 to 1,000 instances on one body with one pump. It reports median, p95 and maximum milliseconds. A burst forces every fin to detach together. Heap deltas after collection can vary. These measurements exclude drawing, fleets and general resource networks.

See [issue 32](https://github.com/andreasmwenzel/apogee/issues/32) for measurements and browser captures.

## Landing and structural loads

[Touchdown](src/flight/touchdown.ts) owns the transition from free flight through ground contact to rest or powered departure. It projects the four-leg footprint and live mass properties into the plane of travel, samples terrain across the footprint and tracks the ground in rotating coordinates. The first low foot can touch before the base center. Save the active contact state with the flight. Advance it at physical rates through 4×, with no rails steps. A settled craft leaves the solver. Water, capsules, large cross-plane tilts, broadside strikes, gearless arrivals and speeds above 40 m/s use the immediate [impact path](src/flight/impact.ts).

[Landing](src/flight/landing.ts) knows only a rigid body, a stance and a local plane. Both flight and the chamber advance it at 240 Hz. [Contact impulses](src/flight/impulse.ts) act at the feet, so friction changes spin and redistributes load. Measure compression, damping, brace shear and hard stops separately. The flight adapter applies the outcome to the vehicle and records a touchdown report. [Axial crushing](src/flight/crush.ts) passes residual impact energy through successive parts. Keep catalog and stage mutations out of the impulse solver.

The [chamber](tests/harness/chamber/README.md) and [shared flight](src/flight/strike.ts) use the same [joint ratings](src/flight/joints.ts). The chamber follows repeated planar collisions. Flight resolves each normal impulse against a core row, tests the velocity change against that part’s tolerance, then spends available impact energy on overloaded joints in descending order. The command section keeps flying if the pod survives. [Ground impact](src/flight/impact.ts) still uses the axial crush sequence after the gear has done its work.

[Hull splitting](src/flight/wreck.ts) walks the stack once. Crushed rows retain their geometry and exposure time in a short visual event. Each surviving connected section becomes one [free body](src/flight/debris.ts) before the carrier is rebuilt. Its pose comes from the uncut hull. Its velocity includes the rigid motion at its midpoint and any axial recoil. Remaining propellant contributes to mass. These fragments are inert. Only a staged, burning radial booster retains a motor setting and consumes fuel.

[Released hardware](src/flight/separation.ts) shares one integrator for gravity, drag, spin and ground contact. The room sweeps these bodies against other pilots in free flight, even after loss of the carrier. A hard second hit destroys the whole section. The carrier and other detached objects are excluded. Solo flight checkpoints include the free bodies. The cleanup age (default 120 s) applies only at slow unpowered ground contact. A primary change or retirement clears the solo group. [Orbital debris](src/flight/debris-rails.ts) keeps moving. Each tick checks player clearance using hull size, travel and a 50 m margin. Distant inert pieces skip the contact sweep. Short vacuum steps use velocity Verlet and longer clear coasts use Kepler propagation. Powered stages, close passes and atmospheric entries stay in local physics. They have no fleet entry. In shared flight the [room](src/cooperative/debris.ts) keeps released bodies in their original primary frame across retirement, departure and changes of primary. A new pilot taking the slot inherits no collision exemption. The room ends when the last pilot leaves.

The [feed](src/cooperative/debris-feed.ts) identifies each piece for the life of the room. The server sends spawns, changed velocities after ship contact, motor cutoff, destruction and removal outside pilot checkpoints. Each ordered socket gets a fresh baseline on join. Backpressure leaves its pending changes intact. Each publication budgets 16 KiB of debris per recipient, with a single oversized design allowed through alone. Changes and predicted encounters go first. Aging prevents starvation and a 30-second simulated correction interval bounds drift under normal load. [Clients](src/cooperative/debris-view.ts) propagate from the packet tick and draw pieces within 2 km. A visual prediction cannot damage a ship. The [breakup measurements](research/2026-12-18-physical-separation.md) separate coasting from dense contact.

[Entry forecasts](src/flight/entry-forecast.ts) give a room 128 new short segments per tick. For a distant atmospheric fragment or a burning motor, sample acceleration and heat near the middle of the next 4 to 30 ticks. Check proximity every tick and spend actual fuel. Resume local steps near a pilot, terrain, burnout, high drag or a predicted thermal failure. A changed primary, heat setting or drag invalidates the segment. An exhausted budget leaves later pieces on local physics. No scheduled outcome can destroy a piece. Clients continue local propagation between corrections.

In air, detached hardware uses the bare hull stagnation flux, heat capacity and 960 K failure temperature. Its skin starts at 285 K on first exposure. Both renderers show the glow above 600 K while in air. In a planetary frame, vacuum preserves the last reading without integrating heat. In the stellar frame a free part absorbs direct sunlight and radiates as a bare skin. This omits eclipses and waste heat. The constant-flux exposure forecast solves for equilibrium and time to failure. Piloted flights retain the full thermal balance. The launch lab can disable entry heating.

Ground breakup uses the remaining speed at each crush. A ship strike redirects a provisional 5% of residual energy into opposing axial impulses. [Impact settings](src/flight/impact-settings.ts) define the defaults, slider bounds and validation for F3 → Impact physics. For a headless trial, dispatch `{ type: 'impacts', value: { ...impactDefaults, recoil: 0.1 } }` to a session or send the same command through the host’s room input. Only the host can change room values. A revision publishes the settings for the room. The controls affect subsequent steps, including existing debris. Reset restores the defaults. See the [secondary impact trials](research/2026-12-18-secondary-impacts.md).

## Time and coordinates

System time is `epoch + flight.t` in seconds. Switching ships can change the epoch of a suspended burn while preserving its mission time. Body phases already include the epoch. Pass mission time to the [ephemeris](src/world/ephemeris.ts). In a [burn sequence](src/flight/maneuvers.ts), only the first burn has an absolute mission time. Later burns store delays.

[Time warp](src/flight/warp.ts) has two modes. Physics warp repeats the 1/60 s step up to 4×, so a flight follows the same path at any of those rates. Rails warp needs a coasting ship above the atmosphere. It moves the ship along its conic in steps that stop short of the atmosphere, the edge of the current sphere of influence or a moon's sphere. The ordinary step handles each crossing. Landed and docked ships turn in closed form at any rate.

Flight uses SI units and radians. At system time zero the launch site is on +Y, north points along −Z and orbital angles increase clockwise. [Ground coordinates](src/world/ground.ts) undo spin over the full system time. Advance parked ships by elapsed time alone. [Terrain](src/world/surface.ts) uses these same coordinates during descent, contact and EVA. Terra spins upright, so its equatorial pad stays in the plane of the system. Use inertial velocity for orbits, [air-relative velocity](src/flight/rotation.ts) for drag and ground-relative velocity for touchdown.

## Orbital sandbox

[Map traffic](src/map/sandbox.ts) uses parent radii measured from the center, angles in degrees and phase in fractions of a period. A periapsis of 1.25 puts the low point 0.25 radii above the surface. [Sandbox tests](tests/sandbox.test.ts) show a custom orbit.

## Model limits

[Drag](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/) and [fin stability](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-aerodynamics/) are tuned for play. [Entry heating](src/flight/loads.ts) uses the [Sutton–Graves approximation](https://ntrs.nasa.gov/api/citations/20220018610/downloads/AIAA_Aviation_2022_Paper-6.pdf?attachment=true#page=2) with a hull thermal mass plus independent fin skins. [Radiation](src/flight/thermal.ts) uses a common opaque finish, diffuse phase-dependent planetary reflection, and averaged planetary infrared. The 72 W/m² internal source is a gameplay assumption. Fins use nominal lift area and the hull uses a cylindrical area estimate. Rails steps sample the moving orbit at most five seconds apart, including with a full battery. Skipping ahead to a departure window bypasses thermal cycles. The [eclipse forecast](src/world/forecast.ts) can miss grazing events.

### Local flight history

The session owns command order and tick boundaries. A recorder can subscribe without importing browser storage or network code. A segment starts after launch observers have initialized the vessel. It records accepted commands in order, the number of step calls, events and the ending checkpoint. Engine, catalogue and record format versions are independent. Bump the relevant version when an old recording would play differently. Replay is a local diagnostic on trusted input. It cannot establish authenticity.

Solo play stores the latest 32 segments per system in IndexedDB, separate from saves. A flight can remain open indefinitely. Significant events, 256 inputs, 128 events or 108,000 steps close a segment, with earlier samples after 10 seconds under dynamic pressure or on gear, 30 seconds under power and 30 minutes in coast. Transfers and externally stepped intervals start fresh baselines. Career rewards and other application effects outside session commands are outside replay scope. The ring may lose its tail on abrupt close. Nothing is uploaded.

The fleet ID survives parking. Revisiting a log point creates a separate sandbox flight with its source ID and mission time. Opening F3 is observational. Enabling experimental physics makes the flight local-only, including after resetting sliders, transferring fuel or returning to a previous log point. Evaluate historical segments together with the vessel's current status. Standard indicates possible future eligibility only. Sandbox is player-reported. Neither is verified.

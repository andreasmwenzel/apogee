# Extending Apogee

See the [contributor map](AGENTS.md) for a feature-to-file index and focused test commands.

## From input to flight

1. [Controls](src/app/controls.ts) translate keys, touches and `data-do` clicks into actions. [Held controls](src/app/held-controls.ts) track which keys and pointers still own each axis. [The entry point](src/app.ts) routes actions, creates controllers and mounts the current Preact screen.
2. [Workshop edits](src/app/workshop.ts) change a draft. [Part dragging](src/app/part-drag.ts) previews a candidate until release. Launch sends the draft and pilot choice to [command dispatch](src/flight/commands.ts), which validates the design and research tier.
3. [The frame loop](src/app/frame.ts) converts elapsed time into fixed simulation ticks. [Flight events](src/app/flight-events.ts) update research, records, audio and notifications. A replacement session gets a new subscription.
4. The UI reads `s`, the current browser state. Its flight, bodies, countdown, pause and warp getters follow `runtime.session`. Controllers that survive a ship switch should read the current flight at the time of the action. `runtime` also keeps transient resources such as audio and frame timing outside the profile.
5. [The scene](src/render/scene.ts) selects the map, assembly or flight view. [The vehicle layer](src/render/vehicle-layer.ts) owns mesh replacement, stage debris and hit testing. [The map camera](src/map/camera.ts) passes a projection to [map drawing](src/map/draw.ts) and retains the returned hit targets for the next interaction.

For example, follow `stage` in [the stage rail](src/ui/staging.tsx) through `action()` and [flightAction](src/app/flight-actions.ts). TypeScript checks browser commands against the [Send signature](src/app/controllers.ts). The [dispatcher](src/flight/commands.ts) accepts unknown payloads, checks pause and stage lock, then takes the next nonempty group from [stageSequence](src/vehicle/staging.ts). [fireStageGroup](src/flight/propulsion.ts) changes the ship. The session emits `staged` on separation and `stagingChanged` otherwise.

### What gets saved

| Data                                                    | Owner                                                           | When to use it                                                                                                                                                          |
| ------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Career and sandbox drafts, blueprints, lab, preferences | [Profile](src/app/profile.ts)                                   | Persist program-wide progress and the design on the workbench. While flying a borrowed craft, `runtime.workshop` preserves the previous vehicle and its world settings. |
| One manual checkpoint                                   | [Program](src/progress/program.ts)                              | Save or restore from Mission control.                                                                                                                                   |
| Live craft and recorded mission events                  | [Registry](src/fleet/registry.ts)                               | Continue a vessel or start a new flight from a recorded event.                                                                                                          |
| Other pilots' published orbits                          | [Room client](src/fleet/client.ts) and [relay](server/fleet.ts) | Display remote traffic while connected. The local pilot cannot board a remote ship.                                                                                     |

[Checkpoint validation](src/flight/checkpoint.ts) checks incoming data. [Session state](src/flight/session-state.ts) converts live body references to IDs, rebuilds the system at the saved epoch and restores older equipment defaults. When adding a saved field, check the schema, the restoration path and [the checkpoint tests](tests/checkpoint.test.ts).

## Fleet and time

[The registry](src/fleet/registry.ts) owns one record per flight under `apogee-vessel-v1-<id>`. A flight has a session snapshot, the world time at which it was saved and a chronological event log. Resuming an event allocates a new flight ID. Taking control of an existing ship preserves its ID. The browser stores records separately so the frame loop only writes changed vessels at save time.

World time equals the active session’s epoch plus the vehicle’s elapsed flight time. A new launch starts its elapsed clock at zero. When the pilot switches ships, the registry advances stable orbits analytically, rotates landed craft with the ground and places docked craft at Meridian. For a guided transfer the registry runs the flight integrator up to the foreground clock, including sphere changes, fuel consumption and capture. The session returns to analytical coasting on arrival. A suspended manual burn retains its control state and mission time. Boarding it sets a new epoch so the planets stay on the shared clock.

[Rendezvous planning](src/fleet/rendezvous.ts) compares transfer ellipses and phasing laps at the intersection of two orbital planes. Each option compiles to three ordinary maneuver nodes. A switch during the approach invalidates those nodes because the target can move independently. A fuel transfer checks relative speed and range again at execution, then updates the tanks and logs of both vessels.

## One flight session

[session.ts](src/flight/session.ts) runs without a DOM, Three.js or a browser clock. One session owns one vehicle. The host advances it at 60 ticks per real second. Under time warp, a tick consumes more simulation time and subdivides the integration steps. Only an unpowered, high-altitude coast uses larger steps.

```js
import { createSession } from './src/flight/session.ts'
import { design } from './src/vehicle/parts.ts'

const game = createSession({ scale: 1, rotation: true })
const achieved = new Set()
const unsubscribe = game.subscribe((event) => {
  if (event.type === 'orbit') achieved.add(event.body)
})
game.dispatch({ type: 'launch', value: { site: 2, config: design(), auto: true } })
for (let i = 0; i < 60 * 240; i++) game.tick()
const checkpoint = JSON.parse(JSON.stringify(game.snapshot()))
const restored = createSession({ checkpoint })
unsubscribe()
```

Treat `state` as read-only. Submit changes with `dispatch({ type, value })`. It returns a boolean. The flight controls use signed values from −1 to 1 for steer, yaw, bank and trim, and 0 to 1 for throttle. Send zero on key release. Launch accepts a site, config, assist flag and part tier. The app opts into rotation by default. The session constructor also supports a static universe for isolated tests. Use [`transfer`](src/flight/moon-transfer.ts) for a moon or [`route`](src/flight/routes.ts) for another planet. Both take a target body ID. Use `abort` to stop guidance before capsule separation. See [controls.ts](src/app/controls.ts) and [app.ts](src/app.ts) for mappings.

## Flight model

[sim.ts](src/flight/sim.ts) integrates inertial state and computes orbital elements relative to the active primary. [rotation.ts](src/flight/rotation.ts) subtracts the local velocity of the rotating atmosphere for aerodynamic forces. The model follows the velocity-squared dependence in NASA’s [drag equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/) and approximates stabilizing moments from the fins as described in [rocket aerodynamics](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-aerodynamics/). Mach corrections, damping and control authority are tuned for play.

[propulsion.ts](src/flight/propulsion.ts) uses the vacuum rating for propellant flow and interpolates toward sea-level specific impulse using density as a pressure proxy. [rcs.ts](src/flight/rcs.ts) calculates the center of mass and three diagonal moments of inertia using cylinders and point masses measured from the nose. Manual controls mix thrust and torque per nozzle. Each RCS block owns a separate propellant mass in kg. The stage delta-v calculation carries this mass as payload. [eva.ts](src/flight/eva.ts) integrates pack burns with the rocket equation in the local surface frame.

[wheels.ts](src/flight/wheels.ts) derives wheel torque (N·m), battery capacity (EC) and solar output (EC/s at Terra) from the retained assembly. The flight stores the shared battery fraction in `wheelCharge` and the toggle in `wheels`. Missing values mean full charge and enabled for existing checkpoints. Staging drops each bank’s proportional charge. Manual steering, rate damping and attitude holds share torque limits. The wheels use one EC per 25 kN·m·s of absolute motor torque across all axes. Engines supply up to 4 EC/s and solar wings use the same irradiance sample as heating. Scripted ascent and landing guidance retain their own steering commands.

[loads.ts](src/flight/loads.ts) uses the Sutton–Graves form for stagnation heating, with a single thermal mass, radiative cooling, sacrificial shield mass and accumulated load exceedance. See the [NASA entry heating discussion](https://ntrs.nasa.gov/api/citations/20220018610/downloads/AIAA_Aviation_2022_Paper-6.pdf?attachment=true#page=2). The thresholds and material properties are game parameters. Full size uses Earth-like radius, spin and tilt for Terra, with [NASA’s Earth facts](https://science.nasa.gov/earth/facts/) as a reference.

[expedition.ts](src/flight/expedition.ts) handles `land` and `return`. Powered descent targets ground-relative speed and radar height. Return guidance hands control back before atmospheric entry. The pilot fires the remaining groups through `stage`. The final separator leaves the unpowered pod with its existing velocity and angular rate. [Parachute physics](src/flight/parachute.ts) integrates inflation and checks for canopy failure. Drag acts on the current vehicle mass in the regular integration step. On the surface the session keeps the vehicle fixed to the rotating world. Use `eva`, `sample` and `relaunch` for crew operations. [docking.ts](src/flight/docking.ts) solves for the station’s location at intercept and tracks relative range until capture. The station supports `dock`, `refuel` and `undock`. [routes.ts](src/flight/routes.ts) propagates candidate departures on a copy of the flight and coasts analytically to the selected window. Guided route changes spend delta-v from the live stages.

[kepler.ts](src/flight/kepler.ts) solves for the change in eccentric anomaly and advances the position and velocity with Lagrange coefficients. This path requires a bound coast with no thrust or air, periapsis clear of the ground and atmosphere, and an orbit inside the current sphere of influence and clear of the child orbits. Other steps keep the split gravity kicks and numerical drift. The independent conic predictor in [maneuvers.ts](src/flight/maneuvers.ts) supplies the ground track and eclipse forecast.

## Solar geometry and time

[The system definition](src/world/system.ts) creates the bodies and their parent relationships. [Ephemeris](src/world/ephemeris.ts) accumulates parent-relative positions at the requested time. The initial offset is a shared phase angle in radians for planets around Sol. A checkpoint without an offset retains the old zero phase. The standalone app starts in morning light. A prelaunch map samples a separate preview time. An active flight always uses mission seconds, including while paused and at high warp.

The simulation uses the inertial orbital plane with north along negative Z. The launch site starts on positive Y. [planet-light.ts](src/render/planet-light.ts) converts inertial coordinates to the same tilted rotating frame used by the instruments. Flight rays pass through an east, up, south basis first. The map, nearby worlds in the flight sky and the curved horizon use the same surface shader. On the map, future ground points undo the extra rotation between now and arrival. A local projection clips the back of the globe.

Sunlight at the vehicle uses overlap of apparent disks and the strongest individual occluder. An unobscured Terra-distance flux of 1,360 W/m² sets the game scale. The thermal model averages absorption over the hull and samples direct illumination about once per simulated second during ordinary flight integration. The fast-forward to an interplanetary departure window skips the intervening thermal cycles. The globe shader draws an approximate soft shadow from one foreground body. Multiple simultaneous shadows, atmospheric refraction and detailed heat transfer between parts are omitted.

[forecast.ts](src/world/forecast.ts) samples 96 intervals and bisects crossings of 50% sunlight for one unpowered orbit. Short, grazing events between samples can be missed. [Solar tests](tests/solar.test.ts) check geographic coordinates, surface velocity, timing of eclipse transitions against live flight, occultation, cooling and closure of an eccentric orbit after ten revolutions.

## Maneuver planning

A `node` command creates or edits one plan in a stable coasting orbit. Its optional value is `{ axis, amount }`. Use `angle` for true anomaly in radians, `eta` for seconds ahead, or `prograde`, `normal` and `radial` for velocity increments in m/s. The head stores absolute mission time. Each `appendNode` adds a successor with a relative coast duration. `sequence` propagates all legs in order and reports cumulative cost. Editing targets the final leg. Execution advances the head after every successful burn. Use `circularize` to set the vector, `execute` to arm and warp, `disarm` to return to editing or `removeNode` to discard it.

[maneuvers.ts](src/flight/maneuvers.ts) propagates the current conic with Kepler’s equation. Prediction and execution resolve the same orthogonal burn frame from the velocity and orbital normal. Execution uses the live integrated state, splitting the final step at the scheduled time. The fuel calculation is shared with guided transfers. A mission observer can subscribe to `nodeArmed`, `burn` and `nodeRemoved`. A successful `burn` reports the actual simulation time and delta-v.

## Missions and unlocks

The session emits countdown, cancelled, launch, staged, orbit, encounter, transfer, landed, sample, liftoff, docked, refueled and ended events. [program.ts](src/progress/program.ts) maps flight events to objectives and stores a versioned checkpoint. The app awards each milestone once. Each event includes the tick, simulation time and current body ID. The notice event is for player-facing messages. Use typed events for mission rules. Store objective progress separately from the physics snapshot and retain the unsubscribe function.

## Vehicle assembly

[The catalog](src/vehicle/catalog.ts) defines hardware properties, stable IDs and research levels. Preserve array order for old saves. [Parts](src/vehicle/parts.ts) converts stored blueprints and creates empty designs. Use `emptyDesign()` for a new vehicle. `design()` without arguments produces the legacy reference vehicle used in simulation tests.

[Assembly](src/vehicle/assembly.ts) stores axial nodes from nose to tail. Side propulsion and equipment belong to their host tank. The pod accepts one main canopy, one drogue and a radial set with two or four copies. An inline separator belongs to the node above the joint and drops with the stage below. A radial separator belongs to the side group and its mass scales with the number of copies. `compose()` derives the legacy scalar fields. `problem()` explains why a draft cannot fly. `compile()` groups tanks with the engine below and reverses the result into ignition order. [Propulsion](src/flight/propulsion.ts) computes active engines, fuel use and stage separation. A radial stage can fire alongside the core.

For a new attachment type, update [sockets and movement](src/vehicle/attachment.ts) and [assembly validation](src/vehicle/assembly.ts) together. The model, hit tests and software fallback share `geometry()`. Check both [WebGL meshes](src/render/rocket.ts) and [Canvas drawing](src/render/canvas-vehicle.ts). The catalog sets each pod's crew or probe role. That choice sets crew access, impact tolerance, height and appearance.

[Staging](src/vehicle/staging.ts) derives manual action groups from the compiled stages. The session accepts `stage`, `stageLock` and `staging` commands. A drag sends the pending sequence signature, source group, optional action ID, destination and whether to join. The simulation rejects stale drops. The saved `stageOrder` uses ignition and separation IDs ranked from the nose, and deployment IDs by pack type. Before flight, the first row is reserved for exposed launch engines. Moving the first ignition out of this row marks that motor as waiting at build time. A parallel core can still provide launch thrust. An empty ID array represents a drop target. Space skips empty stages. Rows that lose all their hardware disappear, and the sequence closes once no actions remain. An upper separation discards all lower stages. Early ignition arms a covered engine until separation. Arrow edits take a remaining stage index and a direction of −1 or 1, with index 0 for the main parachute and string IDs `chute1` and `chute2` for the drogue and radial set. The workshop stores split ignition on the engine or orbital node, and deployment timing on the parachute. The offset counts backwards through propulsion and separator groups in half steps. Odd offsets join a group and even offsets select a gap. The group number orders independent deployments in the same gap. Flight edits live on the session snapshot. Designs saved before the `joints` flag retain massless built-in joints (index −1) at existing propulsion boundaries. Older flight snapshots retain their installed equipment. The drogue defaults to its own manual stage before the landing canopies. Each pack in `f.chutes` stores flight timing, inflation and line failure state. The sum of effective canopy areas contributes to drag.

[Impact resolution](src/flight/impact.ts) uses ground-relative velocity. A critically damped leg model consumes vertical energy over a 0.65 m stroke. Sideways speed and residual vertical speed after bottoming out reach the hull. Each crushed axial part dissipates energy according to its catalog impact speed. The touchdown report records losses and peak compression. On a surviving flight, `f.hull` stores the remaining assembly and `f.stages` stores its usable propulsion and fuel. The original `f.config` remains the launch blueprint. Thermal and sustained aerodynamic failure still apply to the whole vehicle.

[rehearsal.ts](src/vehicle/rehearsal.ts) runs a separate assisted vehicle at 60 Hz for up to ten simulated minutes. It uses the same propulsion, pilot and staging functions as flight. Rehearsals share the ephemeris but emit no session events. Optional blueprint fields `fill`, `airStart` and `target` specify core fill percentage, delayed ignition and the target apoapsis multiplier. The vacuum delta-v budget integrates each set of concurrently firing engines until one runs dry.

## Views

[The assembly screen](src/ui/assembly.tsx) owns the stack and build tools. [The parts library](src/ui/part-library.tsx) owns search, thumbnails and comparison stats. Assembly and [the launchpad](src/ui/launchpad.tsx) share [the vehicle summary](src/ui/vehicle-summary.tsx). [The stylesheet entry](src/styles/index.ts) sets cascade order. Search a selector across `src/styles` and `src/ui` to find its responsive rules.

[The flight instruments](src/ui/flight.tsx) and [the map inspector](src/ui/map.tsx) read the current browser state. Three.js renders persistent meshes, the camera, orbital globes and detached stages in [viewport.ts](src/render/viewport.ts). [spaceport.ts](src/render/spaceport.ts) batches static launch-site geometry. [horizon.ts](src/render/horizon.ts) samples the sky using the view direction. Below Terra’s horizon the shader intersects each camera ray with a sphere and samples the coast in launch-site coordinates. Local geometry, camera height and the sphere radius use a common scene scale. Orbital albedo, atmospheric haze and the local shore share one ray-sphere intersection. [surface.ts](src/world/surface.ts) supplies the rotating terrain height to radar, collision, camera clearance and the mesh in [hardware.ts](src/render/hardware.ts). Terra’s procedural shore uses a spherical collision surface. The vehicle, deck, shadows, plumes and panorama share the same camera. Surface drops use a raycast transformed to tank-local coordinates. [The map](src/map/camera.ts) handles camera movement and selection independently of physics. [Its drawing pass](src/map/draw.ts) projects orbital paths and labels. [scene.ts](src/render/scene.ts) composes the layers.

## Shared orbits

[The relay](server/fleet.ts) handles WebSocket upgrades at `/fleet` on the same host as the game. The Vite plugins and [production server](server/start.ts) use the same handler. A room and planet scale identify a group of up to 32 sockets. Each connection owns one server assigned callsign and one optional orbit. Empty rooms disappear. A server restart clears all rooms.

[The client](src/fleet/client.ts) publishes a body ID, position in meters, velocity in meters per second and clock rate twice per second during a stable coast. A pause sends a zero rate. Thrust or loss of the orbit sends JSON `null`. The server rejects invalid scales, nonfinite numbers, unbound orbits and paths that reach the atmosphere or leave the body's sphere of influence. It trusts the client to simulate the flight. Room codes provide grouping without authentication.

The receiver propagates the last state with [coast](src/flight/maneuvers.ts) for up to one second at the sender's rate. Each viewer places the resulting orbit around the parent in their own system. Network latency and independent clocks limit position accuracy. [In sync](src/progress/program.ts) compares periods relative to the shorter one, independent of the ships' positions. Peer states never enter saves or collision physics.

Run `node tests/multiplayer.ts` after building to exercise two browser sessions against a local relay. [Framework tests](tests/framework.test.ts) cover checkpoint restoration. Only restore trusted snapshots.

## Camera behavior

The camera orbits a vehicle at the scene origin. The local tangent plane translates by the flight displacement and altitude. A lower elevation bound keeps the camera above the pad. During a wide pullback the visual globe distance increases, with the planet kept behind the ship. This affects rendering only.

The map uses its own Three.js perspective camera with a quaternion orientation. Its visible frame stores a 3D center and span in meters. [map-scene.ts](src/map/map-scene.ts) renders textured worlds, stellar background, orbital rings and the vehicle path in span units relative to that center. Labels and picking use the same camera projection. Focus flights interpolate across scales between moving bodies. Manual pan and rotation cancel any pending transition at the visible frame. Wheel easing applies one scale increment per frame around the pointer. Pinch gestures apply translation and scaling immediately at the moving midpoint. The map follows a local body's motion by adding its position delta to the camera, preserving the player's pan offset.

Each map sphere uses the physical radius divided by the frame span. For distant objects the renderer compresses camera distance and radius by the same factor to retain angular size and avoid far clipping. Short sections of very large orbits are sampled near the camera in double precision. Pointing at a marker during zoom moves the pivot to its depth while keeping the eye fixed. Subsequent rotation preserves the picked body’s screen position. Panning releases the lock.

Run `node tests/low-flight.ts` after building to check the manual ascent at 1.9 km. It freezes the simulation clock during camera movement, checks the instruments and measures image detail along both axes to catch stretched sky textures.

Run `node --test tests/map.test.ts` to check zoom anchors, time warp, interrupted transitions and flights between moving worlds. Run `npm run build && node tests/camera.ts` for the standalone browser camera checks.

## Orbital sandbox

Append an object to the exported `sandbox` array in [sandbox.ts](src/map/sandbox.ts). For example, this adds a polar survey vehicle around Selene.

```js
{
  id: 'selene-polar',
  name: 'Polar Survey',
  kind: 'probe',
  parent: 'Selene',
  pe: 1.25,
  ap: 2.2,
  tilt: 90,
  node: 15,
  phase: 0.4,
}
```

Use a unique lowercase ID starting with a letter. The remaining characters can include digits and hyphens. The map reserves `active` for the player and `meridian` for the docking station. The supported kinds are `ship`, `station`, `relay`, `probe` and `asteroid`. Set `parent` to the name of a star, planet or moon in the system.

Distances are multiples of the parent radius measured from its center. A periapsis of 1.25 puts the low point 25% of the body's radius above the surface. Leave out `ap` for a circular orbit. Periapsis must clear the atmosphere and apoapsis must stay within the sphere of influence. The starting periapsis direction runs clockwise from +Y toward +X by `node` degrees. Positive `tilt` inclines the velocity toward −Z at periapsis. Set `phase` to a fraction of the orbital period elapsed since periapsis at time zero.

The map evaluates each object on an independent two-body orbit at the preview or flight clock. Parent translation is added when projecting the local state. These objects exert no gravity and have no collision, control or save state. The active ship reads the live session. Meridian shares its initial state with [docking.ts](src/flight/docking.ts). Selecting a map object only changes the inspector and camera. Station rendezvous and mission commands remain separate.

Run `node --test tests/sandbox.test.ts` for element validation, period closure, station alignment and tracking. Run `npm run build` and open the standalone game to see changes, or use `npm run dev`. The browser check is `node tests/traffic.ts`.

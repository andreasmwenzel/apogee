# Apogee roadmap

Use the current task and its acceptance checks to decide what to build. Keep later missions out of today's code. Add a setting, saved field or abstraction only when the behavior under test needs it.

## Ongoing Vehicle Assembly Building (VAB) playtests

Work directly with the developer on one playable change at a time. Try it on a real craft together and decide what to keep. Revisit the VAB as new systems give players more to plan.

Possible sessions include adding a part, trying assembly without camera panning and testing manual flight at lower Career science tiers. Decide camera behavior with the developer in their own playtests.

### Scripted assembly and connected stations

Keep every VAB build reproducible through code. Start with the [scripted rocket](docs/scripted-assembly.md) and compare its compiled stages and flight against the editor. Extend the same part and joint identities through editing, symmetry, docking and separation. A cut should leave one vehicle per connected component.

For the first station trial, give pilot 8 a connected station. Trigger staged releases, simultaneous releases and arbitrary joint failures. Check mass, linear momentum and angular momentum. Compare incremental and full compilation for each split, counting reused and rebuilt geometry, inertia, structure, aerodynamics, power and heat data. Measure the slowest tick separately from steady flight. A field of pre-positioned modules only measures debris handling.

## Cooperative milestone · Fly a tanker mission together

Two pilots design their own rockets, launch from neighboring pads, reach orbit, rendezvous, dock, transfer fuel and return safely. Coordinate externally. Keep the equivalent single-player fleet mission playable throughout.

### Next · Playtest shared flight across devices

In signed-in play, Friends manages visits and Shared flights. Local development also supports a temporary shared Sandbox. Two browser pilots can launch their own rockets and see each other in flight. The room harness exercises eight ships. The separate launch lab retains the physics switches and simulated network conditions.

1. Run the game server privately for the first cross-device test. Record dated reports, tested commit, settings and limitations in `research/`.
2. Scale from two to eight connected pilots. Test owner and warp holder controls, shared warp stops and opt-in maneuver pauses. Verify the earliest sphere-of-influence boundary wins across ships.
3. Measure input response, drift and bandwidth under latency, jitter, stalls and constrained CPU. Compare remote update rates against server truth. Verify formation flight before trusting proximity estimates for docking.
4. Have two pilots watch each other launch from separate devices, coordinate a rendezvous externally and verify that another system's clock remains independent. See the [cooperative flight design](ARCHITECTURE.md#cooperative-flight-design).
5. Rejoin after a short disconnect. Keep the disconnected pilot's ship flying at its last throttle, authenticate the returning pilot and reject duplicate controls. Let the host take it over meanwhile. Test Shared warp succession separately. Only the temporary Sandbox removes the ship on departure.

### Leaving flight and play styles

Follow the [play styles](docs/vision/multiplayer.md#play-styles). Keep Career and Sandbox independent of the two play styles.

1. **Personal.** Checkpoint locally and sync directly to Convex. Return to an interrupted flight paused. Revert the whole system to launch or segment start.
2. **Visits.** Let the owner toggle join requests, approve individual pilots and keep flying with existing guests. Test a live transfer mid-burn, a failed comparison, a lost acknowledgment and a return to browser control with a disconnected guest still under thrust.
3. **Shared.** Test joining before the creator returns, warp succession, an emergency return to 1× and unattended flight. Keep reverts unavailable. Explore longer missions and per-ship permissions next.

### Find and approach a friend

Select a pilot as a target independently of camera follow. Show range, closing speed, relative velocity, closest approach and time to intercept in a common frame. Add relative prograde and retrograde guidance. Test a delayed launch, an intentional flyby and a braking approach. Compare both pilots’ instruments with server truth during packet stalls, staging and a change of primary.

### Contact and capture

Use the [collision physics trials](#collision-physics) to check glancing contact and rebound before tuning port capture. Verify that both clients agree after the server corrects their paths and returns warp to real time.

Require compatible ports, safe closing speed, alignment and permission from both pilots for capture. A failed capture should leave both pilots able to back away if their ships are intact. Show who has control, allow a handoff and test pilot responsibilities while connected. Decide the authority model after trying it with two people.

### Dock two ships in orbit

Pilots can already refuel at Meridian. The next step is to fly a tanker to a ship they launched earlier. Start with two ships in one pilot’s fleet.

- **Approach.** Select the other ship, match its orbit and use relative speed and port alignment to guide the final approach.
- **Dock.** Align the ports manually. Once they connect, the ships fly as one craft. Use the existing tank transfer controls across the connection when crossfeed is open.
- **Undock.** Fly each ship independently again. Each keeps its own parts, damage and remaining fuel.

**Personal acceptance flight.** Leave a ship in orbit with too little fuel to return. Launch a tanker and dock with it. Verify that closing crossfeed blocks transfer, then open it and transfer enough fuel for the return trip. Save and reload while docked. Undock, check both tank balances and bring the first ship home.

**Two-pilot acceptance flight.** Repeat the rescue with independent clients and no prepared orbit. Recompile the joined craft on capture and both ships on separation. Update mass, center of mass and inertia as fuel moves. Check conservation of fuel and momentum, crossfeed permissions, loss of a connection during transfer and recovery without duplicate vessels. Each pilot must retain a viable return path.

## Collision physics

**In flight.** The [shared server](src/flight/contact.ts) exchanges linear and angular momentum between moving core hulls. Solid-ground landings with deployed gear can rebound, slide, tip, shear a brace or exhaust suspension travel. The [crash chamber](tests/harness/chamber/README.md) shares the planar gear solver and tests joint separation with compiled stack geometry. The [landing trials](research/2026-12-18-landing-loads.md) show how stance, fuel and traction change the result.

**Secondary impacts.** A severed tank or engine can hit a third pilot. In a developer Sandbox, use F3 → Impact physics to compare identical approaches under different joint, recoil and drag settings. Repeat the [three-pilot crossing](tests/debris.test.ts) with delayed clients. Check first contact, correction distance and event bandwidth. Shared rooms retain orbiting pieces across pilot departure. Before enabling collisions within a debris cloud, measure a tightly packed 3D breakup, recheck long-lived rooms under sustained launches and test corrections near returning hazards.

**Make failures readable.** [Flight breakup](research/2026-12-18-flight-breakup.md) gives a core part three outcomes. It stays attached, separates with its neighbours or is destroyed. Compare matched strikes in the [joint trials](research/2026-12-18-joint-fracture.md) and in orbit. Check whether pilots can point to the first failed joint, explain why the capsule survived and improve their next design. Prioritize contact accuracy around diameter changes and exposed side hardware before adding further damage states.

**Make the next landing a design choice.** Show the support footprint and loaded center of mass in the VAB. Try two gear widths with a real mass or packaging cost. Compare the same approach across fuel loads and headings, then ask pilots to diagnose a tip or slide from the touchdown report and correct it on a second attempt. Check the projected two-foot model against independent feet on uneven terrain before relying on it for cross-slope landings.

**Check the result in orbit.** Repeat a push through the center of mass and off center with the same two vehicles. Check linear and angular momentum, energy loss and the direction of spin. Keep the [unequal mass, fast crossing, near miss and chained impact tests](tests/contact.test.ts). Extend contact to rotating hulls and exposed hardware as these trials demand.

**Decision point.** Can a pilot explain a slide or tip and prevent it on the next attempt? Can the same contact calculations explain a glancing collision in orbit? Use those results to decide how far to generalize the model before adding more surfaces.

- **Soft ground.** Compare rock, sand and regolith. Vary footpad area and vehicle load. Test uneven sinking, a foot catching during a skid and liftoff after settling.
- **Water.** Test entry and flotation separately. Compare controlled and broadside entries at matched speeds, then vary mass and displaced volume. Check deceleration, immersion, buoyancy, righting or capsizing and whether the crew can exit. Include a capsule and a tall booster.
- **Damage and recovery.** Start with loss of function and physical separation where it matters. Preserve the mass and geometry of attached hardware. Trace loads through joints, tune failure thresholds in playtests and check that detached debris carries away its share of momentum. Try bringing a surviving pod home after an engine loss.

## Later missions

These flights describe what players should eventually be able to do. Choose the implementation when work starts on each mission.

- **Bring a spaceplane home.** Plan for stability as fuel burns, survive atmospheric entry and land on a runway. Repeat with damage to one wing. Check that visible damage, handling and the restored flight agree.
- **Assemble a station in orbit.** Launch two modules separately, dock them and keep the station intact through a tanker visit.
- **Resupply a Selene outpost.** Survey a site, establish an outpost and return with supplies. Drive to a second site, collect a sample and bring it back to Terra.

## Rendering pipeline for parts, worlds and pilots

Plan for **300–500 selectable parts** across reusable families. Try 1,000 entries as a stress test for search, icons and Career performance previews. These are planning targets. The catalogue, installed hardware and objects visible in a frame have separate costs. The builder currently allows 32 axial nodes and up to 16 side entries on a host. Symmetry can draw several copies of one entry.

Run `node tests/harness/render-cost.ts` to count geometry in the current models. The first three Blender parts total 14,108 packed bytes before base64 and 868,248 bytes of vertex and index buffers for one decoded copy of each. At that average, 500 unique models would take about 2.35 MB packed and 145 MB decoded, before textures, GPU copies or repeated hardware. One current EVA character uses roughly 2–3.5 MB of geometry. Measure terrain, atmosphere, water, shadows, animation and nearby ships in the same scene before setting device limits.

After building, run `node tests/harness/render-scene.ts` for a scene comparison. At 1366 × 800, the reference vehicle took 92 WebGL draw calls in the VAB and 193 on the pad across all passes. These counts include the environment. They measure submitted work, and frame time still needs testing on real devices.

1. **Show a usable vehicle immediately.** Keep catalogue metadata, small SVG icons and simple procedural family meshes available at startup. Preserve attachment points, picking, paint, plume origins and silhouettes across detail levels. Keep Canvas usable on its own. Check whether Canvas-only clients can skip downloading WebGL assets.
2. **Load detail where the pilot looks.** The game already unpacks embedded models on first use. As artwork grows, split hosted detail into cacheable family downloads. Prioritize the current craft, then parts being inspected. Prefetch likely choices while idle. Keep the standalone file self-contained and defer decoding there. A slow or failed fetch must leave the basic mesh usable.
3. **Share a frame budget.** Choose detail by projected size with different thresholds for zooming in and out. Use close detail in the VAB and for nearby pilots on foot. Simplify distant craft, terrain tiles, planets and animation. Share immutable buffers across repeated parts, batch compatible materials and release unused detail when switching scenes. Keep physics, saved designs and multiplayer timing independent of loaded assets.
4. **Test the whole scene.** Try 25, 50 and 100 visible part copies on a phone and desktop. Inspect a stack, stage during ascent, approach a second ship, then walk near a landed craft with another pilot in view. Repeat with eight ships at different distances. Compare cold and cached startup, first inspection stalls, draw calls, texture and geometry memory, and 95th percentile frame time. Aim for 33 ms on phones and 16.7 ms on desktop. Verify memory settles after repeated trips between the VAB, orbit and surface.

## Hosted solar systems

Personal systems checkpoint ships and designs in the browser and sync to Convex File Storage. The [Phase 1 plan](docs/solar-systems.md#phase-1) tracks invitations, save import, recovery and monitoring.

**First milestone.** An invited pilot starts a design on one device, launches it and leaves it in orbit. After a server restart, the pilot boards the same ship on another device with the original fuel, research, blueprints and fleet history intact.

The [multiplayer plan](docs/solar-systems.md#after-phase-1) covers shared flight after that milestone.

## Delivered

- [x] Sign in, load flight assets and choose a private system from a map at its saved time.
- [x] Preview system colors on a rotatable rocket, unlock new trim in Career and choose a separate pilot theme.
- [x] Build in 3D, unlock parts through research and resume paused flights.
- [x] Set tank loads, route [fuel pumps](https://github.com/andreasmwenzel/apogee/issues/35) and [keep the core full through booster separation](tests/pump.test.ts).
- [x] Check instruments and staging on the pad, ignite one group at a time and revert to Assembly.
- [x] Fly through rotating air and manage entry heating, structural damage and landing speed.
- [x] Chain maneuver nodes, dock and refuel at Meridian, and fly between planets.
- [x] [Land on Selene, collect a sample, reload on the surface and return to Terra](tests/expedition.ts).
- [x] Share coasting flights in public or invite rooms and track other pilots on the map.
- [x] Release the [offline game](https://github.com/andreasmwenzel/apogee/releases/tag/classic).
- [x] Check [orbital accuracy](tests/expedition.test.ts), [daylight](tests/daylight.ts) and [structural failures](tests/harness/structure.md) in repeatable tests.

[Flight guide](README.md) · [Future ideas](docs/ideas/README.md) · [Test harnesses](CONTRIBUTING.md#test-harnesses) · [Architecture](ARCHITECTURE.md#where-a-new-feature-belongs)

### Flight records and Atlas

- [x] Keep bounded local diagnostic segments for solo flights. Give replay branches their own identity and keep experimental flights off the record.
- [ ] Let a pilot share an achievement or a time interval without retiring an orbiting station. Keep private logs local by default. Distinguish reported activity from independently confirmed results.
- [ ] Before adding a verifier, define trusted starting states, external interactions, model versions and tolerances. Measure replay cost before choosing idle server capacity or separate jobs. Defer a native engine comparison until the same scenarios can exercise both implementations.

### One simulation for local and shared flight

- [x] Use the same hull forecast, contact response and damage model for shared pilots and solo encounters with saved coasting vessels. Exercise automated rendezvous alongside destructive intercepts.
- [x] Keep detached hardware across solo switching, retirement and reload. Compare motor strikes against the same shared flight from both pilot seats.
- [ ] Extend the active set to ballistic ships and background pairs. Measure dense conjunctions separately from quiet coasts.
- [ ] Schedule the next safe interval across active craft, maneuvers, atmospheric entry and changes of primary. Keep the multiplayer host in charge of the system clock.
- [x] Compare identical solo encounters and command sequences in Node and a browser worker. Record [dense and quiet flight costs](research/2026-12-18-solo-debris.md).
- [ ] Retain the other participants needed to replay a contact in the flight log. Measure input delay and snapshot transfer costs before moving live flight off the rendering thread.

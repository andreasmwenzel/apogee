# Apogee roadmap

Use the current task and its acceptance checks to decide what to build. Keep later missions out of today's code. Add a setting, saved field or abstraction only when the behavior under test needs it.

## Ongoing Vehicle Assembly Building (VAB) playtests

Work directly with the developer on one playable change at a time. Try it on a real craft together and decide what to keep. Revisit the VAB as new systems give players more to plan.

Possible sessions include adding a part, trying assembly without camera panning and testing manual flight at lower Career science tiers. Decide camera behavior and Orbit assist availability with the developer in their own playtests.

## Fuel management · Acceptance flight

[Fuel management (#35)](https://github.com/andreasmwenzel/apogee/issues/35) starts with a simple rule. A one-way pump moves fuel from its source tank to its destination until the source runs dry or the destination fills. Each tank holds its own fuel. Moving fuel changes the center of mass. Dropping a tank takes its remaining fuel with it.

- **In the VAB**, select a source tank, preview the route and select a destination. Connect individual tanks or mirror the pumps across a symmetry group. Set initial fill for one tank or its symmetry group. Save the loads and connections with the design.
- **In flight**, inspect tank levels and pump flow. Show which engines are firing and explain any blocked transfer.

**Acceptance flight.** Pump inward from two T-12 side tanks to a T-36 core. Run three Vector engines at 75% throttle and drain the side tanks evenly. Drop the empty boosters and keep the core engine running with a full core tank. Repeat without pumps. A pilot should be able to explain the difference from the instruments.

## Next · Dock two ships in orbit

Pilots can already refuel at Meridian. The next step is to fly a tanker to a ship they launched earlier. Start with two ships in one pilot’s fleet.

- **Approach.** Select the other ship, match its orbit and use relative speed and port alignment to guide the final approach.
- **Dock.** Align the ports manually. Once they connect, the ships fly as one craft. Use the existing tank transfer controls across the connection when crossfeed is open.
- **Undock.** Fly each ship independently again. Each keeps its own parts, damage and remaining fuel.

**Acceptance flight.** Leave a ship in orbit with too little fuel to return. Launch a tanker and dock with it. Verify that closing crossfeed blocks transfer, then open it and transfer enough fuel for the return trip. Save and reload while docked. Undock, check both tank balances and bring the first ship home.

## Later missions

These flights describe what players should eventually be able to do. Choose the implementation when work starts on each mission.

- **Bring a spaceplane home.** Plan for stability as fuel burns, survive atmospheric entry and land on a runway. Repeat with damage to one wing. Check that visible damage, handling and the restored flight agree.
- **Assemble a station in orbit.** Launch two modules separately, dock them and keep the station intact through a tanker visit.
- **Resupply a Selene outpost.** Survey a site, establish an outpost and return with supplies. Drive to a second site, collect a sample and bring it back to Terra.

## Solar system colors

Present red, blue and green in random order each time the creation form opens. Keep the order stable while the player tries colors. Require an explicit choice and preview it on a rotatable rocket. The chosen primary color stays with the system and sets the default trim for new vehicles.

Career starts with Solar orange and the system color. Each research tier adds a trim through tier 7. Sandbox has the full palette. Save the interface theme on the pilot account, starting with Cobalt.

**Acceptance check.** Try green, then red. Only the preview rocket changes trim. Create the system, pick Mint in Account & preferences and enter Assembly. Check for a red trim on a new craft. Repaint it, reopen it and confirm the chosen trim survives. Start another craft and check that it defaults to red.

## Hosted solar systems

Hosted play progresses alongside the flight work. The hosted picker already remembers a system's clock, mode, scale and rotation. Ships and designs still live in the browser. The [Phase 1 plan](docs/solar-systems.md#phase-1) tracks the work and dependencies for accounts, invitations, save import, recovery and monitoring.

**First milestone.** An invited pilot starts a design on one device, launches it and leaves it in orbit. After a server restart, the pilot boards the same ship on another device with the original fuel, research, blueprints and fleet history intact.

The [multiplayer plan](docs/solar-systems.md#after-phase-1) covers shared flight after that milestone.

## Delivered

- **Launchpad.** Check the instruments, fuel and first ignition group with the engines off. Correct missing ignition or insufficient thrust before launch. Press Space or tap Stage to ignite immediately. Each new press fires one group. Revert to the pad and return to Assembly to change the design.
- **Assembly and Career.** Build in 3D, unlock parts, pursue four mission objectives and restore paused flights. New pilots start with an empty vehicle and choose their level of assistance.
- **Flight.** Rotating air, axial tilt, full-size distances, attitude control, entry heating, finite thermal protection and ground-relative landing speed all affect a mission. Individual fins can heat, bend and break while the original blueprint stays intact.
- **Navigation and exploration.** Chain up to six maneuver nodes, dock and refuel at Meridian, plan interplanetary transfers, land on Selene, walk, collect a sample and recover on Terra. The curved horizon connects the orbital view to terrain, clouds and contact shadows.
- **Shared and offline play.** Share stable coasts in public and invite rooms, track pilots on the map and match orbital periods for science. The original [offline build](https://github.com/andreasmwenzel/apogee/releases/tag/classic) remains available.
- **Engine and testing.** The map inspector samples the selected orbit. Assembly reuses calculations when the design and launch body stay the same. The [test harnesses](CONTRIBUTING.md#test-harnesses) compare missions across revisions, reopen older saves and exercise staging orders.

## Acceptance flight

Fit a part in Assembly, launch from Meridian, orbit Terra, transfer to Selene, land under power, collect a sample, save and reload on the surface, launch again and recover on Terra after atmospheric entry. The same vehicle and its remaining propellant carry through all phases. Test on Standard with rotation enabled.

## Reproducible checks

[Flight tests](tests/expedition.test.ts) measure orbital energy and timing indirectly through return position, orbital radius and insertion speed. They also check rotating air, thermal and structural failure, manual landing, conservation of station fuel, all four outbound interplanetary routes from Terra and checkpoint recovery.

- At a maximum coast step of 0.5 s, the 90 km Standard and 400 km Full size circular cases both returned within a millimetre of the initial point after one period. The isolated eccentric orbit regression requires less than a centimetre of accumulated position error after ten periods. These are numerical checks inside the two-body model.
- [Daylight playback](tests/daylight.ts) measures map rotation, the relative brightness of both hemispheres, pause and warp, and hull brightness during eclipse in offline Chrome.
- The stock Standard crew reached Selene at 0.72 m/s ground speed and recovered on Terra at 6.31 m/s in a headless flight. The trajectory and terrain vary with launch timing and hardware.
- The stock Full size test reached low Terra orbit at 7,805 m/s. Direct recovery peaked at 1,250 K and 6.89 g. This configuration has little propellant left after ascent.
- [Offline expedition test](tests/expedition.ts) installs a survey camera and completes the acceptance flight in Career. A second run docks, transfers propellant, restores the pre-docking checkpoint and travels to Ares. A narrow-screen fallback run checks a two-node maneuver and control placement through EVA. The test controls the browser animation clock while using the same commands, flight state and renderer as normal play.

Use the [structural flight harnesses](tests/harness/structure.md) to reproduce an asymmetric failure in Node, compare Chrome instruments in WebGL and Canvas, or measure the cost of a rebuild. Keep useful new scenarios in the repository so the next change can run the same flight.

See the [flight guide](README.md) for controls and the [architecture notes](ARCHITECTURE.md#where-a-new-feature-belongs) for where to add a feature.

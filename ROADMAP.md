# Apogee roadmap

**First, make it quick to test a rocket.** Move the craft from the Vehicle Assembly Building (VAB) to the pad with the flight instruments live and the engines off. Press Space once to fire the first stage immediately. Keep those same controls through liftoff.

## Further development

The first priority is the launch flow. Start testing it before tackling fuel management or a wider VAB redesign. [Hosted solar systems](#hosted-solar-systems) can progress alongside these missions.

### 1. Fly straight from the VAB

Treat the pad as the first state of flight. Retire the separate launch screen, oversized Launch button and three-second countdown. Give touch players the same action through the staging control. Show the pilot what will fire next and flag problems such as missing ignition or insufficient thrust before they press Space.

**Acceptance flight.** Build a two-stage rocket and take it to the pad. Check the instruments and staging order without burning fuel. Press Space to ignite the first stage. Release it and press again to fire the next group. Return to the VAB, change one part and repeat without losing the design.

#### Keep iterating on the VAB with the developer

Work directly with the developer on small, playable changes. Pick one building or flight task together, watch the developer try it on a real craft, then use that feedback to decide what to keep or change. Revisit the VAB as each new system gives players more to plan.

Early sessions should cover adding new parts, trying assembly without camera panning and testing manual flight with Orbit assist unavailable at lower Career science tiers. Decide the camera behavior and assistance unlocks together after playtesting. Keep existing vehicles, blueprints and pilot preferences intact.

### 2. Launch on the outer tanks

Start with [#35](https://github.com/andreasmwenzel/apogee/issues/35). Attached parts can share compatible fuel by default. Keep the fuel quantity and position of each tank so a transfer changes the center of mass and a discarded tank takes its remaining fuel with it.

**Plan in the VAB.** Set tank drain priorities, crossfeed at decouplers and protected reserves alongside the staging order. Save those choices with the design. An engineering overlay should show which engines can reach each tank, which tanks drain first, how the center of mass moves and what each stage keeps. Try directional fuel lines if pilots need one-way flow that priority alone cannot express.

**Operate in flight.** Let pilots select a source tank, a destination and an amount to transfer. Show how much fuel moved and explain any blocked path. Let pilots inspect fuel flow, temperature and damage on individual parts, and throttle or shut down individual engines.

**Acceptance flight.** Fly the three-engine rocket with both boosters draining evenly. Separate them as they empty and keep the core engine running. Repeat with crossfeed closed. A pilot should be able to explain the difference from the instruments alone.

### 3. Bring a spaceplane home

Extend the [individual fin model](ARCHITECTURE.md#live-structures) to more parts. Account for shielding and exposure to the airflow. Show the center of pressure alongside the center of mass so a builder can see how fuel use affects stability.

Add flexible joints, local overheating, wings and control surfaces. Show which attachment failed and what the pilot can still control. Decide how long to track uncontrolled fragments by testing whether they affect the flight.

**Acceptance flight.** Build a spaceplane, survive atmospheric entry and land on a runway. Repeat with damage to one wing. Check that the visible damage, handling and restored flight agree.

### 4. Assemble and refuel a ship in orbit

Give maneuver burns a duration and test guidance with low-thrust craft and inclined orbits. Add relative navigation, manual port alignment and docking between independently launched ships.

When ports connect, rebuild the combined vehicle and apply the crossfeed settings at the ports. On undocking, each ship should keep its own hardware, fuel, damage and control units.

**Acceptance flight.** Launch a station in two pieces, dock them manually, then send up a tanker. Transfer fuel, save and reload while docked, then fly the tanker home. Account for every tank across the separation.

### 5. Resupply a Selene outpost

Stream terrain beyond the landing area. Match local relief and daylight to the geography pilots saw from orbit. Add surface vehicles and longer excursions so crews can reach more than one site.

Give science instruments distinct experiments. Use contracts and Career unlocks to connect survey flights, cargo deliveries and crew returns. Add multiple save slots so pilots can keep separate campaigns.

**Acceptance flight.** Survey a site, establish an outpost and return on a later mission with supplies. Drive to a second site, collect a sample and bring it back to Terra.

## Hosted solar systems

The hosted picker already remembers a system's clock, mode, scale and rotation. Ships and designs still live in the browser. The [Phase 1 plan](docs/solar-systems.md#phase-1) tracks the work and dependencies for accounts, invitations, save import, recovery and monitoring.

**First milestone.** An invited pilot starts a design on one device, launches it and leaves it in orbit. After a server restart, the pilot boards the same ship on another device with the original fuel, research, blueprints and fleet history intact.

**Then fly together.** Let friends fly separate ships in one persistent system. The host controls time warp. Before adding docking between players, establish who can control each ship while joined and after separation. See the [multiplayer glossary](GLOSSARY.md).

## What can wait

Use attachment, crossfeed and priority to test the fuel design before adding simulated pumps, pipe pressure or electrical wiring. The pump in the [flight lab](tests/harness/structure.md) is an experiment. It lets us test how a failure spreads across systems without making every pilot build a power circuit.

Keep one motion state per rigid vehicle and model local effects where they affect play. Revisit whole-vehicle deformation, multithreading and further optimization when a reproducible flight shows where the current model falls short.

## Delivered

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

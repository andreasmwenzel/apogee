# Apogee flight program

Pilots can already fly from Terra to Selene and back, keep a fleet and sign in to a hosted solar system. Ships and designs still live in one browser. The next two milestones give pilots control over their fuel and let their progress follow them between devices. Shared flight builds on both.

Milestones are in priority order and have no dates. Linked issues hold the acceptance checks.

```mermaid
flowchart LR
  fuel["1 · Fuel choices"] -->|save format| carry["2 · Progress on any device"]
  carry --> together["3 · Fly together"]
  fuel --> docking["4 · Docking and ship systems"]
  together -->|docking between players| docking
  carry --> career["5 · Career and exploration"]
```

## 1. Choose where fuel goes

**Done when** a pilot launches on a core and two boosters, drops the empty boosters and continues with a full core because of the settings they chose.

- [ ] Track fuel per tank, with drain priority, locks, crossfeed and transfers ([#35](https://github.com/andreasmwenzel/apogee/issues/35)). Land the save migration first so hosted ships are stored in the new format from the start.

## 2. Carry progress to any device

**Done when** an invited pilot builds on a laptop, leaves a ship in orbit and flies it from a second device after a server restart. This is [Phase 1 of hosted solar systems](docs/solar-systems.md).

1. [ ] Save the workshop and Career research per solar system ([#17](https://github.com/andreasmwenzel/apogee/issues/17)). This adds the private storage that later saves use.
2. [ ] Keep ships, history and the clock on the server and resume them after a restart ([#19](https://github.com/andreasmwenzel/apogee/issues/19)). Start after the fuel save migration in [#35](https://github.com/andreasmwenzel/apogee/issues/35).
3. [ ] Import local progress into an account ([#21](https://github.com/andreasmwenzel/apogee/issues/21)), once blueprints can be reused across systems ([#18](https://github.com/andreasmwenzel/apogee/issues/18)).
4. [ ] Monitor hosted play ([#23](https://github.com/andreasmwenzel/apogee/issues/23)), then prove restart and backup recovery from a fresh invitation ([#22](https://github.com/andreasmwenzel/apogee/issues/22)).

Two tasks can start at any time. Invitations ([#15](https://github.com/andreasmwenzel/apogee/issues/15)) must land before the recovery test, and the import preview ([#20](https://github.com/andreasmwenzel/apogee/issues/20)) before the import.

Before inviting anyone, choose a host and object storage within the free tiers, and check managed sign-in there with a test account. Neither has an issue yet.

## 3. Fly together in one solar system

**Done when** two pilots fly different ships in the host's system, rendezvous and both find their ships intact the next day.

- [ ] Run every active ship on the game server with one shared clock. The host controls time warp.
- [ ] Let the host invite friends, assign ships and grant control of individual control units.
- [ ] Transfer fuel between pilots' ships using the same tank rules as solo flight.
- [ ] Snapshot and restore a whole solar system.

The closed [shared worlds prototype](https://github.com/andreasmwenzel/apogee/pull/12) explored the clock, permissions and snapshots. Reuse its lessons and tests on the current Svelte and Convex architecture.

## 4. Deepen docking and ship systems

**Done when** a pilot docks two of their own ships by hand, flies them as one and separates them again.

- [ ] Add docking ports, alignment and manual control. Merge two vessels into one rigid body and split them again.
- [ ] Extend docking to two players' ships. Each keeps its crew, fuel, damage and permissions after undocking.
- [ ] Give planned burns a real duration, then check guidance with low-thrust craft and high-inclination departures.
- [ ] Extend individual heating and failure beyond fins to other parts. Make attitude control, including assisted flight, respond to lost hardware.
- [ ] Add an electrical budget for utility parts.

## 5. Give pilots more reasons to fly

**Done when** a pilot who has brought a Selene sample home can pick a new goal and explore past the landing area.

- [ ] Offer repeatable Career contracts after the one-time projects.
- [ ] Add science experiments that need different craft and destinations.
- [ ] Stream surface terrain beyond the landing area. Match relief and daylight to the globe at every latitude, then replace the remaining illustrated backdrops.

## Alongside the milestones

- Move the cockpit and workshop to the compact layouts in the [design guide](docs/design.md). Migrate one panel at a time as features touch it, starting with staging and fuel.
- Publish a [versioned release](docs/releases.md) after each milestone. The only release so far is Classic.

## Ideas for later

- A [flight atlas](docs/solar-systems.md#after-phase-1) of anonymous trajectories, with optional credit and replays. It needs stored flight history from milestone 2.
- Flexible structures, heat conduction between parts, repairs, salvage and persistent debris. [Issue 32](https://github.com/andreasmwenzel/apogee/issues/32) lists them as separate projects.

## Acceptance flight

Fit a part in Assembly, launch from Meridian, orbit Terra, transfer to Selene, land under power, collect a sample, save and reload on the surface, launch again and recover on Terra after atmospheric entry. The same vehicle and its remaining propellant carry through all phases. Test on Standard with rotation enabled.

## Delivered

- [x] Share stable coasts in public and invite rooms. Track live pilots on the system map and match orbital periods for science.
- [x] Preserve the original [offline build](https://github.com/andreasmwenzel/apogee/releases/tag/classic).
- [x] Model rotating air, axial tilt, full-size distances, attitude response, entry heating, finite thermal protection, load failure and ground-relative landing speed.
- [x] Project the coast and orbital surface on one curved horizon. Add cloud density sampling, limb haze, varying terrain, contact shadows and camera clearance checks.
- [x] Fit vehicle parts in 3D, restrict tiers in Career, award four mission objectives and restore paused checkpoints.
- [x] Chain up to six maneuver nodes, dock at Meridian, refuel and plan transfers from low planetary orbit.
- [x] Fly a crew from Terra to Selene and back. Guide powered descent, walk, collect a sample and recover under a parachute.
- [x] Exercise the offline build in Chrome with multiple camera angles, desktop and narrow viewports, mouse and touch input, and accelerated simulation time.
- [x] Reopen drafts in the VAB or on the pad, with separate Career and Sandbox workshops.
- [x] Sign in to a hosted account, create private solar systems and resume each system's clock and settings.
- [x] Heat, bend and lose individual fins in flight. The damage stays with the ship and the workshop keeps the original design.
- [x] Replay flights, old saves, staging and structural failures with on-demand [harnesses](CONTRIBUTING.md#test-harnesses).

## Reproducible checks

[Flight tests](tests/expedition.test.ts) measure orbital energy and timing indirectly through return position, orbital radius and insertion speed. They also check rotating air, thermal and structural failure, manual landing, conservation of station fuel, all four outbound interplanetary routes from Terra and checkpoint recovery.

- At a maximum coast step of 0.5 s, the 90 km Standard and 400 km Full size circular cases both returned within a millimetre of the initial point after one period. The isolated eccentric orbit regression requires less than a centimetre of accumulated position error after ten periods. These are numerical checks inside the two-body model.
- [Daylight playback](tests/daylight.ts) measures map rotation, the relative brightness of both hemispheres, pause and warp, and hull brightness during eclipse in offline Chrome.
- The stock Standard crew reached Selene at 0.72 m/s ground speed and recovered on Terra at 6.31 m/s in a headless flight. The trajectory and terrain vary with launch timing and hardware.
- The stock Full size test reached low Terra orbit at 7,805 m/s. Direct recovery peaked at 1,250 K and 6.89 g. This configuration has little propellant left after ascent.
- [Offline expedition test](tests/expedition.ts) installs a survey camera and completes the acceptance flight in Career. A second run docks, transfers propellant, restores the pre-docking checkpoint and travels to Ares. A narrow-screen fallback run checks a two-node maneuver and control placement through EVA. The test controls the browser animation clock while using the same commands, flight state and renderer as normal play.

See the [flight guide](README.md) for controls and the [architecture notes](ARCHITECTURE.md) for module boundaries, scientific references and model assumptions.

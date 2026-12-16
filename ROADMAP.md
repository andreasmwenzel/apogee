# Apogee flight program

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

## Reproducible checks

[Flight tests](tests/expedition.test.ts) measure orbital energy and timing indirectly through return position, orbital radius and insertion speed. They also check rotating air, thermal and structural failure, manual landing, conservation of station fuel, all four outbound interplanetary routes from Terra and checkpoint recovery.

- At a maximum coast step of 0.5 s, the 90 km Standard and 400 km Full size circular cases both returned within a millimetre of the initial point after one period. The isolated eccentric orbit regression requires less than a centimetre of accumulated position error after ten periods. These are numerical checks inside the two-body model.
- [Daylight playback](tests/daylight.ts) measures map rotation, the relative brightness of both hemispheres, pause and warp, and hull brightness during eclipse in offline Chrome.
- The stock Standard crew reached Selene at 0.72 m/s ground speed and recovered on Terra at 6.31 m/s in a headless flight. The trajectory and terrain vary with launch timing and hardware.
- The stock Full size test reached low Terra orbit at 7,805 m/s. Direct recovery peaked at 1,250 K and 6.89 g. This configuration has little propellant left after ascent.
- [Offline expedition test](tests/expedition.ts) installs a survey camera and completes the acceptance flight in Career. A second run docks, transfers propellant, restores the pre-docking checkpoint and travels to Ares. A narrow-screen fallback run checks a two-node maneuver and control placement through EVA. The test controls the browser animation clock while using the same commands, flight state and renderer as normal play.

## Further development

1. Extend surface exploration beyond the landing area with streamed terrain tiles. Match long-range geography to local relief and daylight at every latitude. Replace the remaining illustrated backdrops as coverage improves.
2. Add finite-duration node burns, more realistic control actuators and independent damage per part. Check guidance with low-thrust craft and high-inclination departure orbits.
3. Add port alignment, manual docking and more vehicles. Extend utility parts with an electrical budget and independent science experiments.
4. Expand the four-objective campaign with contracts and multiple save slots.
5. Let friends [fly together in a player's solar system](docs/solar-systems.md). The host controls time warp. The server keeps the shared clock, validates commands and reconciles snapshots for future docking between players.

See the [flight guide](README.md) for controls and the [architecture notes](ARCHITECTURE.md) for module boundaries, scientific references and model assumptions.

# Station crossing

Build with `npm run build`, then run `node tests/harness/station/server.ts`. Open the loopback server on port 4799 in an isolated browser profile. An optional port argument overrides the default. Keep the host private. No account or database is required.

## Flyby and collision course

Open `/crash` for a hands-off pass through all eight rings at 18 m/s. P1 starts 22 m sideways from the impact line. Open `/impact` for the direct collision. The first ring is about 316 m ahead of your flight reference. Coast into the spoke, or hold L from mission second 2 through 5 to miss it. Follow P8 for a wide shot, or stay with My rocket. Reload for a new room.

P2–P7 observe from circular orbits 320, 470 and 620 m above and below the station orbit. P8 commands the station from outside the rim, clear of the central spine during release. After the last bank separates, P8 makes a 1.5-second engine burn to exit the cloud. This briefly holds shared warp at 1×. All ships remain physical targets. Steering into a ship or changing the breakup can still cause a collision.

Press period repeatedly to step through 10×, 20× and 50×. Two consecutive server frames over budget above 10× drop the room to 10×. On the direct approach the room returns to 1× around 11.7 seconds, about five simulated seconds before hitting the spoke. For the clear pass, finish the RCS burn before accelerating. Nearby pilots flying in formation can stay at 10×. A predicted debris strike also returns everyone to 1×.

The server sweeps the flight hulls against 512 mounted module capsules, excluding P8 from its own mounts. Each struck module takes the impulse with its own inertia and mass. A touch releases that 64-module bank. A rupture also trips the other banks at 18-tick intervals. The host can still fire the separators manually. Free pieces can hit the pilots again.

This is a breakaway mounting experiment. The eight banks follow fixed offsets until contact. Once released, fragments can hit one another, including pieces from different banks and pilot ships. The server checks swept capsule bounds in a moving frame, tests up to 4,096 candidate pairs per tick and resolves the earliest contact per fragment. Both pieces receive velocity, spin and damage updates. Resting speeds below 1 cm/s are ignored. Multiple near-simultaneous strikes on one body can be missed. The solver does not transmit stress through a continuous station hull or collide free fragments with the still-mounted banks.

Run `node tests/harness/station/clearance.ts 20 480` to release after 20 seconds and check the first eight minutes for unintended pilot contacts. Replace 20 with `impact` for the collision route. P1 can hit the station and free debris.

Run `node tests/harness/station/contacts.ts` to measure repeated and distinct pairs, simulation time and one pilot’s serialized updates in three windows. The first 1,000 ticks cover approach, the next 120 cover the initial collision, and the final 480 include the last release and dispersal. Each window counts distinct pairs independently. This excludes transport and rendering.

The test in `tests/station.test.ts` compares coasting and a three-second RCS burn with no release commands.

## Station descent

Choose **Detonate the station in atmosphere**. Click **P8** to follow the six rings, then **Detonate station**. The formation starts near 46 km descending into Terra's atmosphere. Around 15 seconds in, P8 is near 40 km. Four rim charges per ring rupture their tanks and impart opposite impulses to the adjacent modules. Six banks release 18 ticks apart. A thermal loss of the core frees the mounts without firing the charges. Try `--descent` with the Chrome runner below.

The command core is a flight craft. The 384 mounted modules use the same compiled templates and fixed mount approximation as the orbital test. They inherit core temperature at separation. Their individual mass and projected area determine their subsequent drag. The attached rings do not yet contribute to core aerodynamic forces or heating.

## Atmospheric breakup

Choose **Fly the suborbital breakup**. You pilot P1. Click P8 for a tracking shot, then **Break apart ship** before heat destroys the stack. Try 10, 30 and 60 seconds after joining. The instruments still belong to P1. P8 goes through ordinary launch validation and compilation. The harness seeds all eight positions and velocities in descent at about 46 km, then the host can command one normal staging action every 12 ticks. This tests radial release, twelve axial releases and the remaining capsule. No external impactors run in this mode.

## Orbital impacts

Click **Trigger three impacts in orbit**. The camera follows P1 with RCS on. Scroll to zoom. **Group view** frames the formation and **My rocket** restores your previous zoom. I/K and J/L translate. H/N accelerate along the hull. Reload for a new room. Up to four visitors can each run a separate flight.

Three rings of 64 modules coast at 200 km above Terra. Their initial velocities match. The scenario uses no rigid joints before impact. Click **Trigger three impacts** in flight to send the tanks. Three derelict tanks approach different rim segments at 45 m/s. Each tick checks those three pairs with the flight capsule sweep. A sufficiently energetic strike disperses the ring as a unit. Its share of lost kinetic energy goes into translation and spin. Only the incoming tank bursts. Solar wings and other attachments count towards mass but the collision shape follows the core. The scenario skips other fragment pairs and uses ordinary flight contacts against pilots.

Seven server pilots make short staggered RCS burns. They use flight commands and can take damage. They do not open seven network connections. Run `node --test tests/station.test.ts` for thrust, steering, momentum and a deliberate miss.

## Manual separation

Choose **Break apart P8’s station** to start in formation with the six-ring station. You are P1 and host. P8 is a server pilot flying the station core. Click **P8** to see the structure from its centre or **My rocket** to return. Give the initial station time to arrive over the network. Click **Break apart station** once to fire the six banks 18 ticks apart. Press M and toggle **Debris** to track free modules. Reload for a new test.

Attached modules use fixed offsets from P8 in inertial space. They have no independent collision surfaces before separation. The pilotable core follows normal flight rules and its flight mass excludes the station. The test includes attached mass in recoil. A joint connects each module to its parent or the core. Separator masses come from the catalogue. The harness varies impulse between alternating springs and balances each push with its reaction. There is no blast on clean separation.

Run these from the repository root.

- `node tests/harness/station/entry-budget.ts` compares three trigger times and an intact descent, then measures staging ticks, the following ticks and ordinary flight ticks in eight-ship rooms.
- `node tests/harness/station/budget.ts` measures full rebuilds against precompiled geometry, dry mass and structure. It also times physics and JSON publication in an eight-pilot room with one network recipient.
- `node tests/harness/station/chrome.ts 4799` and the same command with `--gl` verify both camera modes, all 384 transitions, the server acknowledgement and the map toggle. The runner prints frame intervals in milliseconds. Add `--entry` or `--impacts` to verify the other two flights. Use the same Chrome graphics backend for comparisons.

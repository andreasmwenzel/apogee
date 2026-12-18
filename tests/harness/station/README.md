# Station crossing

Build with `npm run build`, then run `node tests/harness/station/server.ts`. Open the loopback server on port 4799 in an isolated browser profile. An optional port argument overrides the default. Keep the host private. No account or database is required.

Click **Fly through the wreckage**. The camera follows P1 with RCS on. Scroll to zoom. **Group view** frames the formation and **My rocket** restores your previous zoom. I/K and J/L translate. H/N accelerate along the hull. Reload for a new room. Up to four visitors can each run a separate flight.

Three rings of 64 modules coast at 200 km above Terra. Their initial velocities match. The scenario uses no rigid joints before impact. Three derelict tanks approach different rim segments at 45 m/s. Each tick checks those three pairs with the flight capsule sweep. A sufficiently energetic strike disperses the ring as a unit. Its share of lost kinetic energy goes into translation and spin. Only the incoming tank bursts. Solar wings and other attachments count towards mass but the collision shape follows the core. The scenario skips other fragment pairs and uses ordinary flight contacts against pilots.

Seven server pilots make short staggered RCS burns. They use flight commands and can take damage. They do not open seven network connections. Run `node --test tests/station.test.ts` for thrust, steering, momentum and a deliberate miss.

## Manual separation

Choose **Break apart P8’s station** to start in formation with the six-ring station. You are P1 and host. P8 is a server pilot flying the station core. Click **P8** to see the structure from its centre or **My rocket** to return. Give the initial station time to arrive over the network. Click **Break apart station** once to fire the six banks 18 ticks apart. Press M and toggle **Debris** to track free modules. Reload for a new test.

Attached modules use fixed offsets from P8 in inertial space. They have no independent collision surfaces before separation. The pilotable core follows normal flight rules and its flight mass excludes the station. The test includes attached mass in recoil. A joint connects each module to its parent or the core. Separator masses come from the catalogue. The harness varies impulse between alternating springs and balances each push with its reaction. There is no blast on clean separation.

Run these from the repository root.

- `node tests/harness/station/budget.ts` measures full rebuilds against precompiled geometry, dry mass and structure. It also times physics and JSON publication in an eight-pilot room with one network recipient.
- `node tests/harness/station/chrome.ts 4799` and the same command with `--gl` verify both camera modes, all 384 transitions, the server acknowledgement and the map toggle. The runner prints frame intervals in milliseconds. Use the same Chrome graphics backend for comparisons.

# Station crossing

Build with `npm run build`, then run `node tests/harness/station/server.ts`. Open the loopback server on port 4799 in an isolated browser profile. An optional port argument overrides the default. Keep the host private. No account or database is required.

Click **Fly through the wreckage**. The camera follows P1 with RCS on. Scroll to zoom. **Group view** frames the formation and **My rocket** restores your previous zoom. I/K and J/L translate. H/N accelerate along the hull. Reload for a new room. Up to four visitors can each run a separate flight.

Three rings of 64 modules coast at 200 km above Terra. Their initial velocities match. The scenario uses no rigid joints before impact. Three derelict tanks approach different rim segments at 45 m/s. Each tick checks those three pairs with the flight capsule sweep. A sufficiently energetic strike disperses the ring as a unit. Its share of lost kinetic energy goes into translation and spin. Only the incoming tank bursts. Solar wings and other attachments count towards mass but the collision shape follows the core. The scenario skips other fragment pairs and uses ordinary flight contacts against pilots.

Seven server pilots make short staggered RCS burns. They use flight commands and can take damage. They do not open seven network connections. Run `node --test tests/station.test.ts` for thrust, steering, momentum and a deliberate miss.

# Station crossing

Build with `npm run build`, then run `node tests/harness/station/server.ts`. Open the loopback server on port 4799 in an isolated browser profile. An optional port argument overrides the default. This standalone host serves the built game and cooperative socket. Keep it private. No account or hosted database is required.

Click **Fly through the wreckage**. P1 starts in Group view with RCS on. Hold K for several seconds starting around T+3, then counter with I. Compare with a hands-off run. H/N translate along the hull and J/L move sideways. Scroll to zoom or choose **My rocket**. Reload for a new room. Up to four simultaneous visitors each get a separate run.

The field begins just after a breakup, 300 m ahead in a 200 km orbit. The 96 pairs of empty modules have equal and opposite ejection momentum. Seven server pilots make short staggered RCS burns. They use ordinary flight commands and can take damage. They do not open seven network connections. The game handles fragment propagation and ship strikes. The scenario does not simulate the station before breakup or fragment-to-fragment collisions.

Run `node --test tests/station.test.ts` to check the initial field and compare an unsteered crossing with a translation commanded through the same sequence numbers as a new browser.

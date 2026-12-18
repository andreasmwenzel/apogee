# Shared flight in the cockpit · 2026-12-18 UTC

Tested game and room implementation at `ce7aefa70f468ccbaa4f6d40da4db8a84a170ccb` with Node 24. All sessions ran on one machine. These trials exercise the game server and its flight sessions independently of the [launch lab](2026-12-18-cooperative-launch.md).

## Eight simultaneous launches

Run `node tests/harness/launch/room.ts`. Eight stock vehicles launched together at 1×. Each trial covered ten simulation seconds, including startup, with the normal proximity rules and 60 Hz physics. The steering trial alternated full left and right every half second for every pilot.

| Inputs                          | Mean outbound bytes/s per pilot | Busiest pilot, bytes/s | Packets carrying peer geometry across all pilots |
| ------------------------------- | ------------------------------: | ---------------------: | -----------------------------------------------: |
| No steering                     |                          25,816 |                 28,457 |                                                8 |
| Two steering changes per second |                          29,941 |                 32,042 |                                                8 |

All eight ships remained in flight in both trials. Each recipient got one initial geometry packet. The extra cost of steering came primarily from owner checkpoints. At this input frequency, the room emitted about 240 kB/s in total. The figures count serialized JSON at the server's send boundary and exclude upstream commands, transport framing, encryption, retries and rendering. The busiest pilot column uses a ten-second average, so it cannot predict a short launch burst.

## Correctness checks

- `node --test tests/cooperative.test.ts` checks staggered launches, independent room time, duplicate commands, host authority, warp interruption, staging geometry and a one-time stop at an unarmed maneuver.
- `npm run test:backend` exercises eight actual WebSocket clients using a test admission callback. A ninth pilot, a missing credential and a foreign origin are refused. Host succession and access revocation work. An injected simulation exception terminates the affected room while another room continues. The normal hosted account server refuses shared flight upgrades.
- After building, `npm run test:cooperative` drives two isolated game clients through assembly, invitations, launch, independent throttle, shared time, the map, host succession and retirement. Canvas also checks that a Career host can launch the saved Career draft with an empty Sandbox workshop.

## What remains unknown

The next trial needs separate devices on a private deployment. Record command acknowledgment delay, visible corrections on the controlled vehicle, frozen remote tracks, frame times and server deadline misses during simultaneous staging. A remote estimate is only a visual aid. This test provides no evidence about docking accuracy or internet latency. Disconnect currently removes the vehicle, so use disposable flights.

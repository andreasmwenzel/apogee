# Shared flight contact · 2026-12-18

Tested `420ae55` with Node 24. This build contains the launchpads, group and follow cameras, updated wakes and server contact response.

## Crossing and deflection

At 200 km above Terra, two identical ships start 120 m apart, closing at 10 m/s. Orbital warp stops near 100 m. A side impact between the rounded cores reverses the closing motion. They separate at about 2 m/s and reach about 19 m apart six seconds after closest approach. Both remain controllable. The previous build let them pass within 4 cm without changing course.

Run `node --test tests/contact.test.ts tests/cooperative.test.ts`. The room test also requests physical warp during approach and checks the immediate contact packet, 1× rate and authoritative state for both pilots. Direct solver tests cover unequal staged mass, a 3 km/s crossing, a glancing hit, a near miss, initial overlap, multiple contacts, pitched hulls and different primary bodies. They check total linear momentum and that translational kinetic energy does not increase.

The 0.2 rebound coefficient is a playtest choice. A high-speed impact tests detection only. The current model has no crushing, spin transfer, damage, port capture or contact with protruding hardware.

## Private playtest

Two isolated Chrome profiles using hardware WebGL completed launch, tracking, throttle, map, host succession and retirement through a private HTTPS deployment. Eight WebSocket clients separately joined one room, readied vehicles and launched together. All eight received tracks for eight powered ships. The game and clients ran on the same machine. This verifies routing and the room protocol. It gives no evidence about playability across devices or internet latency.

The separate ten-second [room trial](../tests/harness/launch/room.ts) averaged 21,940 outbound JSON bytes per pilot per second during straight ascent and 27,000 with repeated steering. This excludes transport overhead and measures ordinary flight rather than a collision burst. All eight rockets remained active in both runs.

Next, fly on separate devices. Measure correction distance and visibility of close approaches under jitter and constrained CPU. Check that a lost connection can be recovered before committing a long mission to this setup.

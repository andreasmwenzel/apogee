# Shared launchpads · 2026-12-18 UTC

Tested `d5ba08e44c386609763f32ae70ffc23f01c8c164` with Node 24 on one machine. All pilots used the same server process. The video uses scripted pilots and the game's Canvas renderer. It measures flight behavior independently of browser and network delays.

## Three vehicles

Run `node tests/harness/launch/film.ts launch.mp4` with Chrome and FFmpeg. All three launched at tick zero, from equatorial Terra pads 100 m apart. Each pilot commanded staging when the current stage ran out of fuel. The first tick above Terra's 48 km atmospheric boundary and the altitude at tick 6352 were recorded from the room simulation. The movie samples every eighth tick during 4× playback, so its first displayed crossing can occur slightly later.

| Pilot | Design                 | First tick in space | Flight time | Final altitude |
| ----- | ---------------------- | ------------------: | ----------: | -------------: |
| 1     | Violet, single core    |               5,600 |     93.33 s |       68.25 km |
| 2     | Titan, heavy boosters  |               4,962 |     82.70 s |       97.88 km |
| 3     | Cobalt, light boosters |               5,047 |     84.12 s |       86.71 km |

All three reached space. The test ends during ascent and makes no claim of a stable orbit.

## Eight vehicles

Run `node tests/harness/launch/room.ts` for ten seconds at 1× with eight simultaneous stock launches. The server sent an average of 21,384 bytes per second per pilot without steering and 26,398 with two alternating steering commands per second per pilot. The widest-spaced ships receive fewer distant updates than in the [earlier study](2026-12-18-shared-flight.md). This is serialized outbound JSON before WebSocket framing and transport overhead.

Run `node tests/harness/launch/room.ts --packet` to reproduce the [example message](2026-12-18-flight-packet.json), formatted here for readability. The compact payload is 1,088 bytes. At tick 12 pilot 1 receives fresh motion for pilots 1–3. The other five remain in the roster and use earlier samples until their next update. Owner checkpoints and vehicle changes cost more, so multiplying this example by the packet rate underestimates total bandwidth.

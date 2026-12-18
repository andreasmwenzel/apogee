# Offline play

The browser game already plays offline. The Classic `Apogee.html` and local saves need no network. The open question is how offline play relates to hosted solar systems.

## Trust follows what others see, not the platform

A desktop client is no more trustworthy than a browser tab. Packaged JavaScript is easy to edit, and save files sit on the player's disk. Anything a client writes offline is player-reported, in the browser or on Steam.

| Where the data ends up   | Does trust matter?                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| The player's own system  | Hardly. Cheating there only affects the player.                                               |
| A friend's co-op system  | Somewhat. The host's process runs the physics, so a visitor can't change it offline.          |
| The Global Flight Atlas  | Yes, but the stakes are low because tracks are anonymous. Tag the source instead of blocking. |
| Leaderboards or rankings | Yes. Count only flights the server simulated or [verified](verified-flights.md).              |

## Proposal

- **Hosted systems are online only, on every platform.** One server writes a system's state, so its history never forks.
- **Local systems play offline everywhere.** Steam is more reliable here than the browser: files on disk are durable, while browsers can clear site data under storage pressure.
- **Import marks the source.** [Copy local progress into a hosted account](https://github.com/andreasmwenzel/apogee/issues/21) is already the trust gate. Everything that comes through it is labelled player-reported.
- **Offline leases, later and only if players ask.** Before going offline, a client checks a hosted system out exclusively, and nobody else can open it until it syncs back. Ship this on both platforms at once.

## Flight data

Keep player-reported flight data separate from server-simulated data from the start. Every Atlas track records where it came from:

| Source            | Meaning                                                                    |
| ----------------- | -------------------------------------------------------------------------- |
| `server`          | Simulated by our game server.                                              |
| `host`            | Simulated by a player's machine hosting co-op.                             |
| `player-reported` | Flown offline or imported from local saves.                                |
| `verified`        | Player-reported, then confirmed by a [server replay](verified-flights.md). |

What we record decides most of the cost:

- **Coasting is nearly free.** Store orbital elements once per coast segment. The position at any time can be computed from them. Only powered or atmospheric flight needs samples.
- **Atlas tracks** are sparse snapshots plus events keyed by system date. They don't depend on the engine version. Keep them forever.
- **Replays** are the starting state plus player inputs, tagged with the engine version. They are much smaller, but only play back on the version that recorded them.
- **Layout.** Append-only chunks per system, vessel and time range, with a date-bucket index so the Atlas can find who was flying on a date without scanning everything. Clients upload directly to storage through URLs that Convex issues. Desktop clients returning from long offline sessions upload in bursts.
- **Privacy.** Keep Steam and WorkOS identifiers out of track data. Tracks are anonymous by default, as the [Atlas vision](../vision/atlas.md) says.

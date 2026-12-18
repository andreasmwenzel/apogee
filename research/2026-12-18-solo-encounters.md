# Solo fleet encounters · 2026-12-18

Measured at `c46523b` in Node 24. Run `node tests/harness/fleet-cost.ts`. Each process warms for 600 ticks and measures 3,600 ticks at 1×. The table gives the median of three process means and the median of the three 99th percentiles, in milliseconds per pilot tick.

| Other saved coasts |   Mean |    p99 |
| -----------------: | -----: | -----: |
|                  0 | 0.0048 | 0.0154 |
|                  8 | 0.0066 | 0.0202 |
|                128 | 0.0150 | 0.0274 |
|                512 | 0.0520 | 0.0685 |

These are quiet orbits spaced 250 m apart in radius. Results include flight and screening. They exclude loading saves, first access to each orbit, contacts, storage writes, rendering and networking. The local cost for 512 coasts grew by about 0.047 ms per tick over an empty fleet. This says little about a crowded station breakup or a particular player's hardware.

In the browser a sphere-only guard disarmed the economy transfer around 28 minutes before its next burn. A second sweep with the capsule shapes, a relative gravity allowance and frame rotation completed the same route through fuel transfer and reload. Run `node tests/world.ts` after building. A 50× pass at 120 m lateral clearance leaves the target checkpoint unchanged. An intercept at 4,200 m/s crosses 70 m per physics tick and still transfers momentum. Run `node --test tests/registry.test.ts`.

A fixed proximity brake would interrupt harmless rendezvous. Advancing the whole fleet at 60 Hz would also simulate every distant vehicle. The current approach spends work on the active pilot's possible contacts and does not detect collisions between two unattended ships.

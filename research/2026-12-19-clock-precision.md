# Mission time over thousands of years · 2026-12-19 UTC

**Decision.** Advance every mission clock with Kahan summation ([clock.ts](../src/flight/clock.ts)) and keep the remainder in checkpoints. Plain `t += 1/60` lost 0.47 s in the first year and loses minutes to days per year once systems are centuries old. The Kahan clock matched the exact tick count in every window tested, up to 100,000 years. Positions remain 64-bit and frame-relative, so distance is not a precision problem. Rails coasts that chain small steps for centuries are the next limit. They drifted 489 m in 100 years around Sol.

## Clock

Node 24.22.1. Run `npm run harness:clock -- --start <years> --years 1`. Rounding depends on the size of `t`, so each window starts the clock at a late time and advances one year of 60 Hz ticks. The reference is `ticks / 60`. The offset multiplies the plain clock's error by Terra's orbital speed (6.8 km/s), which shows where a planet would be drawn relative to the ship.

| Start (y) | Elapsed (y) | Plain error (s) | Plain offset at Terra | Kahan error (s) | One rounding step (s) |
| --------: | ----------: | --------------: | --------------------: | --------------: | --------------------: |
|         0 |           1 |           −0.47 |                3.2 km |               0 |                  7e−9 |
|         0 |          10 |           +60.7 |                412 km |               0 |                  7e−8 |
|       100 |           1 |            +421 |               2860 km |               0 |                  7e−7 |
|      1000 |           1 |            −481 |               3270 km |               0 |                  7e−6 |
|    10,000 |           1 |           −7700 |             52,300 km |               0 |                  7e−5 |
|   100,000 |           1 |        −123,000 |            837,000 km |               0 |                  7e−4 |

The plain error per year jumps at each power of two of `t` and can change sign. Even 10,000 years in, the Kahan clock resolves 70 µs, which at Terra's speed is 50 cm. A ship's own motion uses `dt` directly and never depended on the clock. Planet positions, terrain spin, maneuver times and cooperative system time did.

Pad steam passed raw mission time to a 32-bit shader uniform, which cannot resolve a 1/60 s step past about 1.6 days. The CPU now computes the cycle phase in doubles and passes the phase and the ignition ramp separately.

## Stepped orbits

Run `npm run harness:coast -- --years 100`. It chains 5 s elliptic drift steps, the rails warp limit, and compares each mark with one closed-form coast from the starting state.

| Years | Low Terra, 100 km, e 0.05 | Sol at Terra distance, e 0.1 |
| ----: | ------------------------: | ---------------------------: |
|     1 |                    6.2 mm |                       9.8 cm |
|     3 |                    7.2 cm |                        77 cm |
|    10 |                     77 cm |                        7.1 m |
|    30 |                     99 cm |                         76 m |
|   100 |                     97 cm |                        489 m |

The heliocentric gap grows roughly with the square of time, which points to along-track drift from a slowly wandering semi-major axis. Extrapolated, a ship stepped on rails for 1000 years would be tens of kilometres off. Parked fleet ships are unaffected because the registry advances them in one closed-form step from the saved state. If long unattended coasts ever run on rails, propagate from a fixed reference state instead of chaining steps.

## Limits

One machine, single runs. Each clock window covers a year, not the whole span. The orbits are two fixed cases without thrust, atmosphere or sphere crossings. The closed-form reference has its own rounding, which bounds how small a measured gap can be.

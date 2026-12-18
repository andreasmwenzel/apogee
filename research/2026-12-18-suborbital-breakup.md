# Atmospheric staging on 18 December 2026

Tested code `fe7e508` with Node 24. Run `node tests/harness/station/entry-budget.ts` from the repository root. See the [flight instructions](../tests/harness/station/README.md) for a browser run.

## What changed

The orbital rig measures large debris fields, but its rings sit outside the flight compiler. Here the normal launch command validates P8's 25 axial nodes, four boosters, four fins, paired accessories and separators. The harness sets initial conditions on descent and asks the server for a normal stage every 12 ticks after the host presses the button. The flight engine releases one radial group and twelve axial stages, rebinds the structure and updates mass properties. Released stages use the simpler debris integrator. This measures the cost of staging a ship within the workshop limits. It cannot establish the cost of compiling a 384-module station.

## What happens if you wait

Eight ships started near 46 km above Terra at 2,100 m/s eastward and 380 m/s down. Each run stopped at pod separation or hull failure.

| Trigger after joining | Elapsed at outcome | P8 altitude | Hull temperature | Result                |
| --------------------- | -----------------: | ----------: | ---------------: | --------------------- |
| 10 s                  |            12.42 s |    41.31 km |            319 K | Capsule and 16 bodies |
| 30 s                  |            32.42 s |    33.01 km |            428 K | Capsule and 16 bodies |
| 60 s                  |            62.42 s |    19.43 km |            859 K | Capsule and 16 bodies |
| No command            |            66.30 s |    17.47 km |            960 K | Thermal failure       |

The 2.4 seconds between first and last separation come from the chosen command cadence. The atmosphere determines the subsequent spread. The intact failure time is specific to this design and descent. Reaching the capsule says nothing about surviving to landing.

## Cost of changing the stack

Five warmups and 30 fresh rooms ran 180 ticks each with immediate activation. Timings cover the whole server room step, including seven other ships. The tick after release captures lazy mass and geometry work. These samples exclude setup, replication, browser rendering and network delay.

| Tick           | Samples |   Median |      p95 |
| -------------- | ------: | -------: | -------: |
| Ordinary       |   4,620 | 0.151 ms | 0.215 ms |
| Stage command  |     390 | 0.249 ms | 0.491 ms |
| Following tick |     390 | 0.216 ms | 0.329 ms |

The measured staging p95 used about 3% of a 16.67 ms tick. Local machine load varied between runs. Do not use this as a VPS capacity estimate or attribute the entire difference to the compiler. Staging also moves hardware into the debris field.

## Tracking P8

WebGL captures from one flight. The HUD continues to show P1's instruments.

![Intact vehicle](station-crossing/entry-intact.webp)
![Separators firing](station-crossing/entry-staging.webp)
![Sixteen released bodies and the command pod](station-crossing/entry-final.webp)
![Atmospheric spread](station-crossing/entry-spread.webp)

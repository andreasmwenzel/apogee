# Station descent and debris drag, 18 December 2026

The private test at `4b12375` starts the six-ring station and seven other craft on a suborbital descent from 46 km. Follow P8 and choose **Detonate station**. The three incoming tanks belong to a separate orbital flight.

## What slowed the stages down

In the ship test at `6cc8365`, debris drag used lengths enlarged for collision and display. The conversion was applied on both axes of the projected cylinder. Its area was too large by 1 / 0.347², about 8.3 times. The correction in `d94c0f8` restores catalogue metres before multiplying lengths. It keeps the existing collision sweep and drag coefficient. Lowering the coefficient would hide the unit error and tie future balance changes to the renderer.

Start the eight-ship entry run, advance 1,800 ticks, send the host command and advance 146 ticks. Measure air-relative velocity and take a single 1/60 s free step on a copy, subtracting the gravity contribution from the velocity change. Compare the first axial stage, 77,188 kg, in both builds.

| Measurement       |       Before |    Corrected |
| ----------------- | -----------: | -----------: |
| Air speed         | 2,051.83 m/s | 2,089.26 m/s |
| Drag deceleration |   20.43 m/s² |    2.55 m/s² |

The ratio differs slightly from 8.3 because the two pieces have already reached different speeds and positions. The corrected craft still spans a wide range of mass per exposed area. The much lighter 3,331 kg assembly saw 3.69 m/s². The intact vehicle uses a separate effective drag area and Mach curve, so a change at staging remains possible.

## Station run

At 15 s the core was 40.13 km above Terra. The server released six banks 18 ticks apart. At 96 ticks after activation the test counted 24 ruptured tanks and 360 free, heated modules. Opposite impulses drive adjacent pairs apart. Later collisions and heating can destroy more pieces. Each rim charge is a commanded event with a preset impulse. The test does not simulate a fuel pressure wave.

The core uses a normal compiled flight. The mounted hardware uses compiled module templates and inherits core temperature at release. Attached modules currently add no drag or thermal area to the intact core. This limits conclusions about the trajectory of a real station.

Run `node --test tests/station-release.test.ts tests/debris-heat.test.ts` and the [station browser harness](../tests/harness/station/README.md) with `--descent`. In the browser run below the button was pressed earlier than the 15 s physics trial. The HUD belongs to P1 throughout.

![Following P8](station-crossing/descent-intact.webp)
![Rim charges](station-crossing/descent-staging.webp)
![All six banks released](station-crossing/descent-final.webp)
![Debris reaching the formation](station-crossing/descent-spread.webp)

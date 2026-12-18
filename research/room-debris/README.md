# Debris flight captures

Captured from `87d42f9` in isolated Chrome sessions. The flight views use the game renderer with a test camera and a diagnostic overlay. The labels are capture instrumentation. The room tests use the real sender and browser debris decoder with an in-process connection. Read the [performance report](../2026-12-18-room-debris.md) for separate network and CPU trials.

## Entry

The two capsule images compare prescribed conditions at 3,600 m/s. The WebGL wake existed before debris heating. The four detached-stage images follow one drop starting 45 km over Terra at 3,600 m/s horizontal and 300 m/s downward. The hull reaches its thermal limit at 62.83 seconds. Filenames use altitude in metres for capsules and 60 Hz ticks for the drop.

| Coasting capsule                 | Heated capsule                   |
| -------------------------------- | -------------------------------- |
| ![100 km](capsule-100000.jpg)    | ![36 km](capsule-36000.jpg)      |
| ![Stage at 292 K](heat-30.jpg)   | ![Stage at 846 K](heat-2700.jpg) |
| ![Stage at 954 K](heat-3700.jpg) | ![Burnup](heat-3780.jpg)         |

The engine fixture below fixes the skin temperature and altitude to isolate each renderer. Rows show 285 K in air, 950 K in air and 950 K in vacuum. WebGL is on the left and Canvas on the right.

![Renderer comparison](skin.png)

## An old engine returns

At 200 km altitude a 121-second-old engine starts 200 m ahead of the target along X and 12 m above its reference point along Y, closing at 40 m/s. The overlay reports three-dimensional distance after the step and the approximate X guard. The solver tests each axis separately at the start of the step. At tick 32 it resumes local checks. Contact occurs at tick 289.

| Outside the guard          | Inside the guard                  |
| -------------------------- | --------------------------------- |
| ![Coasting](rails-6.jpg)   | ![First local tick](rails-32.jpg) |
| ![119 m](rails-123.jpg)    | ![45 m](rails-235.jpg)            |
| ![Approach](rails-286.jpg) | ![After impact](rails-300.jpg)    |

## A pilot leaves during a burn

The [crossing](../../tests/harness/launch/crossing.ts) releases two powered boosters after tick 60. The carrier leaves after tick 90. The remaining ship receives the strike at tick 168. The view follows the authoritative target and renders the field from pilot two's serialized updates. Packet sizes include the whole update.

| Both boosters keep burning | One hits the target        |
| -------------------------- | -------------------------- |
| ![Tick 96](relay-96.jpg)   | ![Tick 132](relay-132.jpg) |
| ![Tick 162](relay-162.jpg) | ![Tick 168](relay-168.jpg) |
| ![Tick 174](relay-174.jpg) | ![Tick 190](relay-190.jpg) |

# Which parts survived the impact?

18 December 2026 · Flight and harness code at `8d94479` · [Reproduction](../tests/harness/bursts/README.md)

The most useful comparison was the same lander striking opposite ends first. At similar speeds, changing attitude decided whether the pilot had a capsule or a detached tank and engine. Keep destruction local and give intact hardware time to fall away. A burst on every broken joint would obscure that distinction.

## Three drops in the game

Each drop began one metre above Terra with a Scout, a 20% full T-12 and a Swift. Speeds below are initial descent speeds. The game applied gravity and any remaining suspension travel before crushing parts. The timing of each flash is a visual approximation. The simulation resolves the damaged hull immediately.

| Approach                               | What happened                                                                                     | WebGL at 1280 × 720                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 26 m/s, gear down                      | Gear bottomed out. The engine failed first and the tank flashed 115 ms later. The capsule landed. | [Strike](breakup/webgl-survive-hit.webp) · [Crush](breakup/webgl-survive-break.webp) · [Survivor](breakup/webgl-survive-after.webp)                                                             |
| 45 m/s, gear down                      | The crush reached the capsule. The last burst began 419 ms after the first.                       | [Strike](breakup/webgl-terminal-hit.webp) · [Crush](breakup/webgl-terminal-break.webp) · [Last burst](breakup/webgl-terminal-after.webp) · [Reduced motion](breakup/webgl-terminal-static.webp) |
| 25 m/s, nose first, 0.5 rad/s, gear up | The pod failed. The tank and engine fell as one connected assembly.                               | [Strike](breakup/webgl-separate-hit.webp) · [Separation](breakup/webgl-separate-break.webp) · [Fall](breakup/webgl-separate-after.webp) · [Reduced motion](breakup/webgl-separate-static.webp)  |

Canvas captures show the [surviving pod](breakup/canvas-survive-after.webp), [nose strike](breakup/canvas-separate-break.webp) and [static debris](breakup/canvas-terminal-static.webp). The static view skips the moving effects.

## Joint and network trials

Run `node tests/harness/chamber/strikes.ts`. Five offsets, five angles and five speeds produced 125 approaches. All three rates (120, 240 and 480 Hz) agreed on the failed joints for each approach. Fracture work stayed within the kinetic energy lost in all 375 runs. At 6 m/s, 15 of 25 approaches left all joints intact. At 35 m/s all 25 broke at least one. This checks numerical consistency for these fixtures. The 12 ms pulse and 20 mm yield travel remain provisional game values.

Run `node --test tests/network.test.ts tests/wreck.test.ts tests/cooperative.test.ts`. Two identical rockets rebounded intact at 4 m/s closing speed. At 10 m/s the joints released everything below each pod. This is an aggressive result worth playtesting with full tanks. A separate 40 m/s trial destroyed the struck row on each ship.

The 10 m/s trial first reported a 46.5 m correction because the position reference jumps from the base of a tall rocket to the base of its pod. Comparing the same nose before and after separation gave an 8.7 cm maximum correction across three uninterrupted profiles and up to 2.14 m under simulated stalls. Five ordered profiles with three seeds each converged to the server checkpoint. A client can miss a 6 m/s change in velocity through its half-second prediction window, so the stalled breakup test bounds both nose errors at 3 m. These are simulated links. Camera motion and physical network latency need a two-player playtest.

## Rendering budget and limits

Compare [air](breakup/sheet-air.webp) with [vacuum](breakup/sheet-vacuum.webp) at four radii from 0.25 to 2.5. The sheets normalize the frame to each radius. The [air stack](breakup/stack-air-0.45.webp) and [vacuum stack](breakup/stack-vacuum-0.45.webp) show different sizes at the same scale. Vacuum leaves no soot. All sampled bursts finished by two seconds.

WebGL batches bursts into one instanced draw. Headless Canvas took about 20–27 ms for 64 simultaneous bursts in the isolated stress case. The game draws the newest 12 per craft on Canvas. This is a work limit, not a measured frame budget. The WebGL probe measures submission only.

The swept shape uses the widest core diameter. A taper can register early, and a protruding booster can miss. Flight fragments replay five seconds of local motion with a planar ground response or short ballistic coast. They cannot hit another ship. Ground crushing and the shared-flight joint test remain different approximations. Neither creates persistent damage states.

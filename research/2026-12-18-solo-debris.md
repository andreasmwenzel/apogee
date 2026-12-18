# Solo debris and shared contacts · 2026-12-18

A pilot should be able to change ships and still be struck by a discarded motor. This run uses the same two-motor crossing in a server room, a solo registry and a saved game. The browser test uses the built game. The worker runs only in the test.

## Reproduce

Use Node 24 with npm ci. The baseline is `6e42863`, the first working solo field. The optimized solver and rate policy are in `0a18333`. The browser worker comparison is in `5797725`. The machine used Node 24.22.1.

```sh
node --test tests/fleet-debris.test.ts tests/debris.test.ts
node tests/harness/fleet-cost.ts
node tests/harness/fleet-debris-cost.ts
npm run build
npm run test:world
```

## Results

In the server room the carrier pilot leaves 1.5 seconds into flight. The equivalent solo pilot retires and the registry reloads. Both detect the strike at 2.8 seconds, tick 168. The target position and velocity agree within 0.000001 per component. Flying the carrier instead hits the stored coast at the same time. Canvas and WebGL both recorded 45.9 m/s on the restored target.

The worker and Node consumed the same stored records in three 120-tick runs with no input, steering, and a 50× warp request. Contact times, surviving stage counts and end states matched. The largest absolute difference across time, position, velocity, pitch and pitch rate was 4.0 × 10⁻¹⁵ in the corresponding component's units. This covers one encounter family. Live flight still runs on the browser main thread.

## Cost

Mean milliseconds per call to the solo session tick, excluding rendering and storage. Each row times 600 normal ticks after 120 warmups, then 20 calls requesting accelerated flight starting at 100×. Near pieces start 25 m out of plane with 1 m grid spacing. Far pieces start at least 500 m out of plane. They copy an inert engine with the target's velocity. These are close misses, with no damage or fragment pairs. Times are single-machine samples.

| Pieces | Position | 1× baseline | 1× optimized | Optimized 1× p99 | Actual accelerated rate | Accelerated mean |
| -----: | -------- | ----------: | -----------: | ---------------: | ----------------------: | ---------------: |
|      0 | Empty    |       0.013 |       0.0118 |           0.0309 |                    100× |           0.0437 |
|     32 | Far      |      0.0275 |       0.0274 |           0.0608 |                    100× |           0.1953 |
|    128 | Far      |      0.0419 |       0.0441 |           0.0772 |                    100× |           0.1633 |
|    512 | Far      |      0.1628 |       0.1612 |           0.6507 |                    100× |           0.7452 |
|   1024 | Far      |      0.2769 |        0.285 |           0.7158 |                    100× |           0.9056 |
|    128 | Near     |      0.1949 |       0.0616 |           0.1041 |                     50× |           6.6696 |
|    512 | Near     |      0.7291 |       0.2156 |            0.258 |                     10× |           4.4044 |
|   1024 | Near     |      1.5582 |        0.438 |           0.6632 |                     10× |           8.1881 |

At 1,024 nearby pieces, caching each target hull until the next impulse and rejecting paths outside its oriented capsule's axis-aligned bounds brought 1× from 1.56 to 0.44 ms. An intermediate run with just that change took 38.47 ms at 50×, down from 89.23 ms at 50×. The remaining improvement to 8.19 ms comes from simulating less time per frame. When more than 128 pieces fall inside the conservative reach test over the requested coast, solo physical warp falls to 10×. This heuristic is deterministic. A predicted strike still stops warp at 1×. A regression compares the dense case against ten ordinary physics steps. We kept all pieces and the 60 Hz collision interval.

At 1,024 nearby pieces the field added roughly 0.5 MB to one vessel record. Ten in-memory store and reload samples averaged 2.24 ms and 8.28 ms respectively, including serialization and validation. Browser storage latency and quota are separate risks. Preparing the map and visible list averaged 0.017 ms before drawing. For comparison, the separate quiet fleet harness with 512 parked coasts averaged 0.051 ms per tick.

## Limits and next experiment

The active pilot and its stages can affect parked coasts. Independent hardware can hit the pilot. Two unpiloted objects still pass one another in solo play. A budgeted scheduler should next compare an all-pairs reference against a spatial index with dated wake-ups. Measure missed contacts, wake-up cost and worst frames for intersecting orbital planes, cluster breakups and atmospheric returns. Also measure browser persistence with many source records before choosing a new storage format.

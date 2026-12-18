# Free fragments in the station crash

On 2026-12-18, I compared the same 512-module approach on **a8b3b11** and **c881eb2**. The first version used the new measurement script against the old simulation. Run `node tests/harness/station/contacts.ts` for the current version. One local, unpaced Node 24 run per version, eight flight sessions and one simulated recipient. No transport or rendering in these timings.

| Room ticks | Pair impulses | Distinct pairs | Physics p95 before / after | Serialized kB before / after |
| ---------- | ------------: | -------------: | -------------------------: | ---------------------------: |
| 1–1000     |             0 |              0 |             0.32 / 0.31 ms |                    718 / 718 |
| 1001–1120  |           754 |            321 |             0.90 / 1.19 ms |                    300 / 392 |
| 1121–1600  |           381 |             96 |             0.48 / 1.14 ms |                    254 / 416 |

Each window counts pairs independently. A pair can receive several impulses as overlapping parts separate. The initial arrangement packs some capsule bounds together, so these figures include contacts at release. They are not counts of individual explosions. Changes to both participants travel through the existing per-recipient feed. The extra traffic continues after separation.

Both WebGL and Canvas received nonzero pitch or yaw rates on 383 distinct free pieces by about 20 seconds in separate browser runs. The [scenario notes](../tests/harness/station/README.md#collision-course) describe the collision limits.

![Released modules tumbling near the pilot](station-crossing/fragment-contact.webp)

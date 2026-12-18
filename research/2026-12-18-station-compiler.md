# What costs time when P8 releases a station?

18 December 2026 · `a17832a` · Node 24 · [Reproduction commands](../tests/harness/station/README.md#manual-separation)

**Keep the compiled module templates.** Six rings with 384 separators needed 12 distinct templates. During separation the server did no module compilation. The released bodies matched the deliberately recompiled reference, and total linear momentum matched on all three axes. The next load test should vary the number of unique designs and actual connected clients.

## One logical CPU

Each trial alternated the two strategies after 12 warmups, with 40 samples per strategy. The comparison releases all banks back to back, excluding initial construction, networking and subsequent coast. Both paths set up the same station first. Rebuilding repeats the geometry, dry mass and structural calculation for every module at release. Each cell gives the range of medians across three trials in milliseconds.

| Modules | Reuse templates | Rebuild all |
| ------: | --------------: | ----------: |
|     192 |     0.097–0.106 | 0.466–0.767 |
|     384 |     0.154–0.169 | 0.734–1.035 |
|   1,024 |     0.402–0.520 | 2.044–3.271 |

The cached 384-module p95 ranged from 0.24 to 0.46 ms. At 1,024 modules it reached 13.44 ms in one run and stayed below 1 ms in the other two. The cause of that spike is unknown. The interactive run distributes release over six banks, one every 18 simulation ticks. There is no guarantee that arbitrary stations fit one tick.

## Room and browser

The room test runs eight ships with one network recipient. Each phase takes five simulated seconds. At 384 modules median physics time rose from 0.078–0.085 ms attached to 0.357–0.398 ms per tick during release. The median cost of preparing and encoding a publication during release was 0.139–0.172 ms. The first run sent 347,169 bytes during those five seconds compared with 129,436 bytes for the preceding five. This includes regular ship updates. No socket transport or internet lag is included.

The browser reuses fixed tank meshes through WebGL instancing. At 1440 × 900 the three-second WebGL sample had a 33.3 ms median and 50 ms p95 both before and during separation. Canvas had a 33.2 ms median before and 33.3 ms during. The graphics backend, device and concurrent jobs affect these short samples. A separate private HTTPS playthrough observed 384 attached IDs, one acknowledged host command, and 384 free IDs. Seven server pilots add no network recipients.

## Scope

These modules are passive. The compiler resolves geometry, dry mass and structural membership. It does not build independent powered spacecraft or solve flexible joints. The station uses fixed offsets from P8. Its core flies with its own mass, and the attached mass participates in separator recoil. Attached modules have no independent collision surfaces. After release the game sweeps modules against pilots, including P8. There are no general debris-to-debris collisions.

![P1 viewing the six rings](station-crossing/station.webp)
![P8 at the core](station-crossing/core.webp)
![Station separating](station-crossing/return.webp)
![Released modules on the map](station-crossing/field.webp)

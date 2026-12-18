# Forecasting atmospheric debris

18 December 2026 · `33627f9` · Node 24 · [Run the trial](../tests/harness/launch/README.md#incremental-entry-forecasts)

A room grants at most 128 new forecasts per tick. The trial held eight observers in orbit above 1,024 spinning engines at 42 km. Each forecast covered 11 ticks in this case. The table measures propagation with proximity checks on one pinned CPU. It excludes contacts, packets and rendering. Each run measured 300 ticks after 90 warmup ticks.

| New segments allowed per tick | Mean pieces using forecasts | Mean ms | p99 ms |
| ----------------------------: | --------------------------: | ------: | -----: |
|                             0 |                           0 |    1.10 |   1.23 |
|                            16 |                         176 |    0.98 |   1.10 |
|                            64 |                         704 |    0.64 |   0.85 |
|                           128 |                       1,024 |    0.44 |   0.71 |
|                         1,024 |                       1,024 |    0.42 |   1.92 |

The unrestricted case kept rebuilding every segment at once. The 128-grant case spread that work over eight ticks. Denied requests use full physics. The cap limits forecast setup cost only.

## Does the estimate change a flight?

A spinning engine started at 47 km and descended at 750 m/s. Compare the 60 Hz reference with the forecast until the first failure or 120 seconds.

| Horizontal speed | Maximum position difference | Maximum skin difference | Result                         |
| ---------------: | --------------------------: | ----------------------: | ------------------------------ |
|        2,300 m/s |                      0.40 m |                 0.004 K | Both survived                  |
|        3,600 m/s |                      1.25 m |                 0.023 K | Both survived                  |
|        5,200 m/s |                      4.80 m |                 0.082 K | 24.917 s vs 24.933 s reference |

The fastest case attempted 127 segments. The difference includes a tick with only one of the two engines still intact. A player crossing the guard forces immediate local physics. That prevents extrapolation through a contact but cannot undo prior position error. The chained booster and engine still hit on ticks 168 and 498 across pilot order, warp and delivery variations. A grazing encounter could change outcome. Keep measuring close passes.

## Solar exposure

For constant incoming power per square metre, the steady temperature is the fourth root of incoming power divided by emissivity times the Stefan-Boltzmann constant. The forecast integrates heat capacity divided by net power from 285 K to 960 K. No finite crossing exists if equilibrium stays below that limit.

At Vesper's orbital radius of 2,200,000 km, a bare powered hull with 72 W/m² internal heat tends to 382 K. It needs to approach within about 336,000 km of Sol to fail in sustained direct sunlight. At 300,000 km failure takes about 448 seconds, and at 200,000 km it takes 151 seconds. These assume an isolated hull without radiators, shadow, fin conduction or changing distance. Flight continues to integrate changing conditions. Detached hardware around Sol uses direct light and emission, without eclipse checks or internal sources. Planet-bound debris keeps its inexpensive vacuum path.
